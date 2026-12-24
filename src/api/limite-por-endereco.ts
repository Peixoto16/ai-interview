// O FREIO POR ENDEREÇO (etapa C, VC-61): quantas vezes um endereço de internet pode fazer algo numa janela.
// O mesmo jeito do freio de senha (`src/conta/tentativas.ts`), mas pela porta da rua: conta ANTES de ler o
// pedido, então um robô não chega nem na fila do scrypt. Fica na memória deste processo (um servidor só,
// ADR 0008) e guarda no máximo 10.000 endereços (o mais antigo sai). O endereço nunca é gravado nem vai ao log.

const LIMITE_ENDERECOS = 10_000;

export interface Limite {
  tentar(chave: string): boolean; // false = passou do limite
}

export function criarLimite(op: { maximo: number; janelaMs: number; agora?: () => number }): Limite {
  const agora = op.agora ?? Date.now;
  const porChave = new Map<string, { desde: number; vezes: number }>(); // na ordem em que entraram
  return {
    tentar(chave) {
      const t = agora();
      let c = porChave.get(chave);
      if (!c || t - c.desde >= op.janelaMs) {
        porChave.delete(chave); // sai do lugar antigo: a janela é nova
        if (porChave.size >= LIMITE_ENDERECOS) porChave.delete(porChave.keys().next().value!);
        c = { desde: t, vezes: 0 };
        porChave.set(chave, c);
      }
      if (c.vezes >= op.maximo) return false;
      c.vezes++;
      return true;
    },
  };
}

// A chave do limite (revisão da etapa C). IPv4: o endereço inteiro. IPv6: só os 4 primeiros grupos (o "/64"),
// porque uma casa ou um servidor com IPv6 ganha bilhões de endereços seguidos e poderia trocar o fim a cada
// pedido para escapar do limite. O IPv4 escrito como IPv6 (`::ffff:1.2.3.4`, que o Node usa) volta a ser IPv4.
// O que não der para entender vira a própria chave (cortada em 64 letras).
export function chaveDoEndereco(endereco: string): string {
  const e = endereco.trim().toLowerCase().split("%")[0];
  const v4 = /^(?:::ffff:)?(\d{1,3}(?:\.\d{1,3}){3})$/.exec(e);
  if (v4) return v4[1];
  const partes = e.split("::");
  if (e.includes(":") && partes.length <= 2) {
    const esq = partes[0] ? partes[0].split(":") : [];
    const dir = partes.length === 2 && partes[1] ? partes[1].split(":") : [];
    const falta = 8 - esq.length - dir.length;
    const certo = partes.length === 2 ? falta >= 1 : falta === 0;
    if (certo && [...esq, ...dir].every((g) => /^[0-9a-f]{1,4}$/.test(g))) {
      const grupos = [...esq, ...Array<string>(partes.length === 2 ? falta : 0).fill("0"), ...dir];
      return grupos.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(":");
    }
  }
  return endereco.slice(0, 64);
}
