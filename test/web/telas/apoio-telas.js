// Apoio dos testes das telas: monta um estado de mentira a partir do estado inicial da loja.

import { ESTADO_INICIAL } from "../../../web/src/estado/loja.js";

export const HOSTIL = '<img src=x onerror="window.invadiu=1">';

/** @param {object} [mudancas] */
export const estado = (mudancas = {}) => ({ ...ESTADO_INICIAL, ...mudancas });

export const nada = () => {};
