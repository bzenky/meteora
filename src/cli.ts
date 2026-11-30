#!/usr/bin/env node

import { enableCompileCache } from 'node:module';

// Static imports would load the app before the cache is on, so the app loads dynamically.
enableCompileCache?.();
await import('./main.js');
