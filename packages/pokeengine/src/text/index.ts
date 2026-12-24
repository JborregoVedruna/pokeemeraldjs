import { registerTexts } from '@pokejs/core';
import battleEn from './battle-en.json';
import uiEn from './ui-en.json';

/**
 * Textos propios de la interfaz y del combate (CLAUDE.md, sección 6). Se registran al cargar el paquete;
 * los del original (strings-en.json) los registra el arranque y los de core vienen en core-en.json.
 */
registerTexts('en', uiEn as Record<string, string>);
registerTexts('en', battleEn as Record<string, string>);
