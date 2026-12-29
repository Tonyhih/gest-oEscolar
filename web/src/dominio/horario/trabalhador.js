import { resolver } from './resolver.js';

self.onmessage = (e) => { self.postMessage(resolver(e.data)); };
