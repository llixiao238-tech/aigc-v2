import { CliError, stripBom } from './utils.mjs';

/**
 * Strict, zero-dependency Blueprint YAML subset parser.
 *
 * Supported constructs:
 * - Indentation-based mappings (`key: value`, `key:` nested blocks)
 * - Indentation-based sequences (`- scalar`, `- key: val`, `-` nested blocks)
 * - Block scalars (`|`, `|-`, `|+`, `>`, `>-`, `>+`, optional explicit indent digit)
 * - Single/double quoted strings, numbers, booleans, null, `[]`, `{}`, simple single-line flow arrays `[a, b]`
 * - Comments: `#` at line start (after spaces) or preceded by whitespace AND followed by whitespace/EOL,
 *   preserving `"#2"`, `#2`, `#ffffff`, `16:9`, and `# Markdown` inside block scalars.
 *
 * Unsupported advanced YAML features (anchors `&`, aliases `*`, tags `!`, tabs, multi-doc `---` inside body)
 * fail fast with exact 1-based line numbers rather than silently corrupting input.
 */

function yamlError(lineNo, message) {
  return new CliError(`YAML 语法错误 (第 ${lineNo} 行): ${message}`, {
    exitCode: 2,
    code: 'YAML_PARSE_ERROR',
    detail: { line: lineNo },
  });
}

function countIndent(rawLine, lineNo) {
  let i = 0;
  while (i < rawLine.length) {
    const ch = rawLine[i];
    if (ch === ' ') {
      i++;
    } else if (ch === '\t') {
      throw yamlError(lineNo, '不支持 Tab 缩进，请使用空格缩进');
    } else {
      break;
    }
  }
  return i;
}

/**
 * Strip trailing inline comments outside quotes.
 * Preserves `#2` / `#ffffff` when `#` is NOT followed by whitespace or EOL.
 */
function stripInlineComment(text, lineNo) {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inDouble) {
      if (ch === '\\') {
        i++;
      } else if (ch === '"') {
        inDouble = false;
      }
      continue;
    }
    if (inSingle) {
      if (ch === "'") {
        if (text[i + 1] === "'") {
          i++;
        } else {
          inSingle = false;
        }
      }
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      continue;
    }
    if (ch === '#') {
      const prevIsSpace = i === 0 || text[i - 1] === ' ';
      const next = text[i + 1];
      const nextIsSpaceOrEnd = next === undefined || next === ' ';
      if (prevIsSpace && nextIsSpaceOrEnd) {
        return text.slice(0, i).trimEnd();
      }
    }
  }
  if (inDouble) throw yamlError(lineNo, '双引号字符串未闭合');
  if (inSingle) throw yamlError(lineNo, '单引号字符串未闭合');
  return text.trimEnd();
}

function findMappingColon(text) {
  let inSingle = false;
  let inDouble = false;
  let bracketDepth = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inDouble) {
      if (ch === '\\') i++;
      else if (ch === '"') inDouble = false;
      continue;
    }
    if (inSingle) {
      if (ch === "'") {
        if (text[i + 1] === "'") i++;
        else inSingle = false;
      }
      continue;
    }
    if (ch === '"') { inDouble = true; continue; }
    if (ch === "'") { inSingle = true; continue; }
    if (ch === '[' || ch === '{') { bracketDepth++; continue; }
    if (ch === ']' || ch === '}') { bracketDepth = Math.max(0, bracketDepth - 1); continue; }
    if (ch === ':' && bracketDepth === 0) {
      const next = text[i + 1];
      if (next === undefined || next === ' ') {
        return i;
      }
    }
  }
  return -1;
}

function parseDoubleQuoted(raw, lineNo) {
  if (!raw.endsWith('"') || raw.length < 2) {
    throw yamlError(lineNo, '双引号字符串格式非法');
  }
  let out = '';
  for (let i = 1; i < raw.length - 1; i++) {
    const ch = raw[i];
    if (ch === '\\') {
      i++;
      if (i >= raw.length - 1) throw yamlError(lineNo, '双引号末尾存在悬空反斜杠');
      const esc = raw[i];
      if (esc === '"') out += '"';
      else if (esc === '\\') out += '\\';
      else if (esc === '/') out += '/';
      else if (esc === 'n') out += '\n';
      else if (esc === 'r') out += '\r';
      else if (esc === 't') out += '\t';
      else if (esc === 'u') {
        const hex = raw.slice(i + 1, i + 5);
        if (!/^[0-9a-fA-F]{4}$/.test(hex)) {
          throw yamlError(lineNo, `非法 Unicode 转义: \\u${hex}`);
        }
        out += String.fromCharCode(parseInt(hex, 16));
        i += 4;
      } else {
        throw yamlError(lineNo, `不支持的转义字符: \\${esc}`);
      }
    } else {
      out += ch;
    }
  }
  return out;
}

function parseSingleQuoted(raw, lineNo) {
  if (!raw.endsWith("'") || raw.length < 2) {
    throw yamlError(lineNo, '单引号字符串格式非法');
  }
  return raw.slice(1, -1).replace(/''/g, "'");
}

function parseKey(rawKey, lineNo) {
  const trimmed = rawKey.trim();
  if (!trimmed) throw yamlError(lineNo, '映射键名不能为空');
  if (trimmed.startsWith('"')) return parseDoubleQuoted(trimmed, lineNo);
  if (trimmed.startsWith("'")) return parseSingleQuoted(trimmed, lineNo);
  if (trimmed.startsWith('&') || trimmed.startsWith('*') || trimmed.startsWith('!')) {
    throw yamlError(lineNo, `不支持高级 YAML 锚点/别名/标签语法: ${trimmed}`);
  }
  return trimmed;
}

function splitFlowItems(inner, lineNo) {
  const items = [];
  let cur = '';
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (inDouble) {
      cur += ch;
      if (ch === '\\' && i + 1 < inner.length) {
        cur += inner[++i];
      } else if (ch === '"') {
        inDouble = false;
      }
      continue;
    }
    if (inSingle) {
      cur += ch;
      if (ch === "'") {
        if (inner[i + 1] === "'") cur += inner[++i];
        else inSingle = false;
      }
      continue;
    }
    if (ch === '"') { inDouble = true; cur += ch; continue; }
    if (ch === "'") { inSingle = true; cur += ch; continue; }
    if (ch === '[' || ch === '{') {
      throw yamlError(lineNo, '不支持嵌套行内流式集合，请改用标准多行缩进格式');
    }
    if (ch === ',') {
      items.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  if (inSingle || inDouble) throw yamlError(lineNo, '行内数组引号未闭合');
  if (cur.trim() !== '') items.push(cur.trim());
  return items;
}

function parseScalar(raw, lineNo) {
  const val = raw.trim();
  if (val === '') return '';
  if (val === '[]') return [];
  if (val === '{}') return {};
  if (val.startsWith('[')) {
    if (!val.endsWith(']')) {
      throw yamlError(lineNo, '行内数组未闭合（仅支持单行简单数组，如 ["#1", "#2"]）');
    }
    const inner = val.slice(1, -1).trim();
    if (!inner) return [];
    return splitFlowItems(inner, lineNo).map((item) => parseScalar(item, lineNo));
  }
  if (val.startsWith('{')) {
    throw yamlError(lineNo, '不支持行内流式对象（除空对象 {} 外），请改用多行缩进或 JSON 文件');
  }
  if (val.startsWith('&') || val.startsWith('*') || val.startsWith('!')) {
    throw yamlError(lineNo, `不支持高级 YAML 锚点/别名/标签语法: ${val}`);
  }
  if (val.startsWith('"')) return parseDoubleQuoted(val, lineNo);
  if (val.startsWith("'")) return parseSingleQuoted(val, lineNo);
  if (val === 'true') return true;
  if (val === 'false') return false;
  if (val === 'null' || val === '~') return null;
  if (/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/.test(val)) {
    return Number(val);
  }
  return val;
}

function isBlockScalarHeader(val) {
  return /^([|>])([+-])?([1-9])?$/.test(val) || /^([|>])([1-9])([+-])?$/.test(val);
}

function parseBlockScalarHeader(val) {
  const style = val[0];
  let chomp = 'clip';
  let explicitIndent = null;
  for (const ch of val.slice(1)) {
    if (ch === '-') chomp = 'strip';
    else if (ch === '+') chomp = 'keep';
    else if (ch >= '1' && ch <= '9') explicitIndent = Number(ch);
  }
  return { style, chomp, explicitIndent };
}

function foldBlockLines(lines) {
  let out = '';
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (i === 0) {
      out = line;
      continue;
    }
    const prev = lines[i - 1];
    if (line === '' || prev === '' || /^\s/.test(line) || /^\s/.test(prev)) {
      out += `\n${line}`;
    } else {
      out += ` ${line}`;
    }
  }
  return out;
}

/**
 * Parse a Blueprint YAML string into a plain JS value.
 * @param {string} source
 * @returns {any}
 */
export function parseYaml(source) {
  const normalized = stripBom(String(source ?? '')).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rawLines = normalized.split('\n');

  let pos = 0;

  function peekNextContent(startPos = pos) {
    let i = startPos;
    while (i < rawLines.length) {
      const raw = rawLines[i];
      const lineNo = i + 1;
      const trimmed = raw.trim();
      if (trimmed === '' || trimmed.startsWith('#')) {
        i++;
        continue;
      }
      if (trimmed === '---' || trimmed === '...') {
        if (i === 0 && trimmed === '---') {
          i++;
          continue;
        }
        throw yamlError(lineNo, `不支持多文档分隔符 "${trimmed}"`);
      }
      const indent = countIndent(raw, lineNo);
      return { index: i, lineNo, indent, raw, text: raw.slice(indent) };
    }
    return null;
  }

  function consumeBlockScalar(parentIndent, headerToken, headerLineNo) {
    const { style, chomp, explicitIndent } = parseBlockScalarHeader(headerToken);
    const blockRaw = [];
    let detectedIndent = explicitIndent ? parentIndent + explicitIndent : null;

    while (pos < rawLines.length) {
      const raw = rawLines[pos];
      const lineNo = pos + 1;
      if (raw.trim() === '') {
        blockRaw.push({ empty: true, raw });
        pos++;
        continue;
      }
      const ind = countIndent(raw, lineNo);
      if (detectedIndent === null) {
        if (ind <= parentIndent) break;
        detectedIndent = ind;
      } else if (ind < detectedIndent) {
        break;
      }
      blockRaw.push({ empty: false, raw });
      pos++;
    }

    if (detectedIndent === null) {
      return '';
    }

    let trailingBlanks = 0;
    while (blockRaw.length > 0 && blockRaw[blockRaw.length - 1].empty) {
      blockRaw.pop();
      trailingBlanks++;
    }

    const contentLines = blockRaw.map((item) => {
      if (item.empty) {
        return item.raw.length > detectedIndent ? item.raw.slice(detectedIndent) : '';
      }
      return item.raw.slice(detectedIndent);
    });

    let result = style === '|' ? contentLines.join('\n') : foldBlockLines(contentLines);
    if (chomp === 'clip') {
      if (contentLines.length > 0) result += '\n';
    } else if (chomp === 'keep') {
      if (contentLines.length > 0) result += '\n';
      if (trailingBlanks > 0) result += '\n'.repeat(trailingBlanks);
    }
    // strip -> no trailing newline
    void headerLineNo;
    return result;
  }

  function parseValueBlock(minIndent, allowSameIndentSeqForIndent = -1) {
    const next = peekNextContent();
    if (!next) return null;
    const isSeqItem = next.text === '-' || next.text.startsWith('- ');
    if (isSeqItem && (next.indent >= minIndent || next.indent === allowSameIndentSeqForIndent)) {
      return parseSequence(next.indent);
    }
    if (next.indent < minIndent) {
      return null;
    }
    if (isSeqItem) {
      return parseSequence(next.indent);
    }
    return parseMapping(next.indent);
  }

  function parseSequence(seqIndent) {
    const arr = [];
    while (true) {
      const next = peekNextContent();
      if (!next || next.indent < seqIndent) break;
      if (next.indent > seqIndent) {
        throw yamlError(next.lineNo, `意外的缩进 (期望 ${seqIndent} 空格，实际 ${next.indent} 空格)`);
      }
      if (!(next.text === '-' || next.text.startsWith('- '))) {
        break;
      }

      pos = next.index + 1;
      const afterDashRaw = next.text === '-' ? '' : next.text.slice(2);
      const afterDash = stripInlineComment(afterDashRaw, next.lineNo).trim();

      if (afterDash === '') {
        arr.push(parseValueBlock(seqIndent + 1));
        continue;
      }

      if (isBlockScalarHeader(afterDash)) {
        arr.push(consumeBlockScalar(seqIndent, afterDash, next.lineNo));
        continue;
      }

      const colonIdx = findMappingColon(afterDash);
      if (colonIdx >= 0) {
        // Inline mapping starting on the `- ` line
        const itemIndent = next.indent + 2;
        const obj = {};
        const key = parseKey(afterDash.slice(0, colonIdx), next.lineNo);
        const valRaw = afterDash.slice(colonIdx + 1).trim();
        obj[key] = parseMappingValue(valRaw, itemIndent, next.lineNo);
        parseMappingInto(obj, itemIndent);
        arr.push(obj);
        continue;
      }

      arr.push(parseScalar(afterDash, next.lineNo));
    }
    return arr;
  }

  function parseMappingValue(valRaw, mapIndent, lineNo) {
    if (valRaw === '') {
      return parseValueBlock(mapIndent + 1, mapIndent);
    }
    if (isBlockScalarHeader(valRaw)) {
      return consumeBlockScalar(mapIndent, valRaw, lineNo);
    }
    return parseScalar(valRaw, lineNo);
  }

  function parseMappingInto(obj, mapIndent) {
    while (true) {
      const next = peekNextContent();
      if (!next || next.indent < mapIndent) break;
      if (next.indent > mapIndent) {
        throw yamlError(next.lineNo, `意外的缩进 (期望 ${mapIndent} 空格，实际 ${next.indent} 空格)`);
      }
      if (next.text === '-' || next.text.startsWith('- ')) {
        break;
      }
      pos = next.index + 1;
      const cleanLine = stripInlineComment(next.text, next.lineNo);
      const colonIdx = findMappingColon(cleanLine);
      if (colonIdx < 0) {
        throw yamlError(next.lineNo, `无法解析的映射行（缺少 ": " 分隔符）: ${cleanLine}`);
      }
      const key = parseKey(cleanLine.slice(0, colonIdx), next.lineNo);
      const valRaw = cleanLine.slice(colonIdx + 1).trim();
      obj[key] = parseMappingValue(valRaw, mapIndent, next.lineNo);
    }
    return obj;
  }

  function parseMapping(mapIndent) {
    return parseMappingInto({}, mapIndent);
  }

  const first = peekNextContent();
  if (!first) return {};
  const result = parseValueBlock(first.indent);
  const leftover = peekNextContent();
  if (leftover) {
    throw yamlError(leftover.lineNo, `顶层存在无法解析的多余内容: ${leftover.text}`);
  }
  return result;
}
