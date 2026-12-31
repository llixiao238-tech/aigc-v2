#!/usr/bin/env node
import { CliError, extractGlobalFlags, printJson } from '../src/utils.mjs';
import { dispatchCommand } from '../src/commands.mjs';

async function main() {
  const { global, rest } = extractGlobalFlags(process.argv.slice(2));
  try {
    await dispatchCommand(rest, global);
  } catch (err) {
    if (err instanceof CliError) {
      if (global.json) {
        printJson({
          ok: false,
          code: err.code,
          message: err.message,
          ...(err.status !== undefined ? { status: err.status } : {}),
          ...(err.detail !== undefined ? { detail: err.detail } : {}),
        });
      } else {
        process.stderr.write(`错误 [${err.code}]: ${err.message}\n`);
      }
      process.exit(err.exitCode || 1);
    }
    const msg = err?.message || String(err);
    if (global.json) {
      printJson({ ok: false, code: 'INTERNAL_ERROR', message: msg });
    } else {
      process.stderr.write(`未预期错误: ${msg}\n`);
    }
    process.exit(1);
  }
}

main();
