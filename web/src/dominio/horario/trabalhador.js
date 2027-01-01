import { resolver } from './resolver.js';

// Pelo caminho envia o avanço (um objecto) e no fim o horário (uma lista)
self.onmessage = (e) => { self.postMessage(resolver(e.data, (avanco) => self.postMessage(avanco))); };
