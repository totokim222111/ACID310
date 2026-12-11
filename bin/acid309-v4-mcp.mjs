#!/usr/bin/env node
// Compatibility entry point for existing three-tool client configurations.
import { startMcp } from './acid310-mcp.mjs';
startMcp({ legacy: true });
