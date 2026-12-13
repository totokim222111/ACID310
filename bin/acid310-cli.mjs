#!/usr/bin/env node
/** Call one ACID310 tool without a persistent MCP client. */
import { readFileSync } from 'node:fs';
import { runOnce } from './acid310-mcp.mjs';

const [name, input, ...extra] = process.argv.slice(2);
if (!name || name === '--help') {
  console.log('acid310 spec|catalog|validate|render|stems|yue2 [request.json|-]\nUse MCP arguments as JSON. Use - to read UTF-8 from stdin.');
} else {
  try {
    if (extra.length) throw Error('Pass a single request file or - for standard input.');
    const args = input ? JSON.parse(readFileSync(input === '-' ? 0 : input, 'utf8').replace(/^\uFEFF/, '')) : {};
    const result = await runOnce(name, args);
    console.log(result.content[0].text);
    if (result.isError) process.exitCode = 1;
  } catch (error) {
    console.error(JSON.stringify({error: error.message}));
    process.exitCode = 1;
  }
}
