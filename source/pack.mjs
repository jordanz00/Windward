// Compacts the shipped page. Comments and spare whitespace go. Names stay,
// so a runtime error still points at the source you wrote. --dev skips this.

const isIdent = (c) => !!c && /[A-Za-z0-9_$]/.test(c);

export function packCode(text, dev = false) {
  if (dev) return text;
  let out = '';
  const n = text.length;
  let i = 0;
  // 'code' | 's' | 'd' | 't' | 'tplExpr'
  const stack = ['code'];
  const push = (s) => { stack.push(s); };
  const pop = () => { if (stack.length > 1) stack.pop(); };
  const top = () => stack[stack.length - 1];
  // Brace depth inside ${...} so nested objects do not end the expression early.
  let exprDepth = 0;

  const needsSpace = (a, b) => {
    if (!a || !b) return false;
    if (isIdent(a) && isIdent(b)) return true;
    // `return /re/` must not become `return/re/`.
    if (isIdent(a) && b === '/') return true;
    // Keep `a + ++b`, `a - --b`, `x / /re/`, `<!--`, `<<`, `>>`, `&&`, `||`, `==`, `!=`.
    if ((a === '+' || a === '-') && (b === '+' || b === '-' || b === '=' || b === '>' || isIdent(b))) return true;
    if (a === '/' && (b === '/' || b === '*' || b === '=')) return true;
    if (a === '*' && (b === '/' || b === '=')) return true;
    if (a === '<' && (b === '<' || b === '=' || b === '!')) return true;
    if (a === '>' && (b === '>' || b === '=')) return true;
    if (a === '&' && b === '&') return true;
    if (a === '|' && b === '|') return true;
    if (a === '=' && b === '=') return true;
    if (a === '!' && b === '=') return true;
    if (a === '?' && b === '?') return true;
    return false;
  };
  const maybeSpaceBefore = (b) => {
    if (!out) return;
    const a = out[out.length - 1];
    if (a === ' ' || a === '\n') return;
    if (needsSpace(a, b)) out += ' ';
  };

  while (i < n) {
    const st = top();
    const c = text[i];
    const nxt = i + 1 < n ? text[i + 1] : '';

    if (st === 'code' || st === 'tplExpr') {
      if (c === "'") { out += c; push('s'); i++; continue; }
      if (c === '"') { out += c; push('d'); i++; continue; }
      if (c === '`') { out += c; push('t'); i++; continue; }
      if (c === '/' && nxt === '/') {
        i += 2;
        while (i < n && text[i] !== '\n' && text[i] !== '\r') i++;
        continue;
      }
      if (c === '/' && nxt === '*') {
        i += 2;
        while (i + 1 < n && !(text[i] === '*' && text[i + 1] === '/')) i++;
        i += 2;
        continue;
      }
      if (st === 'tplExpr') {
        if (c === '{') { exprDepth++; out += c; i++; continue; }
        if (c === '}') {
          if (exprDepth > 0) { exprDepth--; out += c; i++; continue; }
          out += c; pop(); i++; continue;
        }
      }
      if (c === ' ' || c === '\t' || c === '\n' || c === '\r') {
        let j = i;
        while (j < n && ' \t\n\r'.includes(text[j])) j++;
        if (j < n) maybeSpaceBefore(text[j]);
        i = j;
        continue;
      }
      out += c; i++; continue;
    }

    if (st === 's') {
      out += c;
      if (c === '\\' && i + 1 < n) { out += text[i + 1]; i += 2; continue; }
      if (c === "'") pop();
      i++; continue;
    }
    if (st === 'd') {
      out += c;
      if (c === '\\' && i + 1 < n) { out += text[i + 1]; i += 2; continue; }
      if (c === '"') pop();
      i++; continue;
    }
    if (st === 't') {
      if (c === '\\' && i + 1 < n) { out += c; out += text[i + 1]; i += 2; continue; }
      if (c === '`') { out += c; pop(); i++; continue; }
      if (c === '$' && nxt === '{') { out += '${'; push('tplExpr'); exprDepth = 0; i += 2; continue; }
      if (c === '/' && nxt === '/') {
        i += 2;
        while (i < n && text[i] !== '\n' && text[i] !== '\r') i++;
        continue;
      }
      if (c === ' ' || c === '\t') {
        let j = i;
        while (j < n && (text[j] === ' ' || text[j] === '\t')) j++;
        if (j < n && out && isIdent(out[out.length - 1]) && isIdent(text[j])) out += ' ';
        i = j; continue;
      }
      if (c === '\n' || c === '\r') {
        // WGSL does not need newlines; collapse like other whitespace.
        let j = i;
        while (j < n && ' \t\n\r'.includes(text[j])) j++;
        if (j < n && out) maybeSpaceBefore(text[j]);
        i = j; continue;
      }
      out += c; i++; continue;
    }
    i++;
  }
  return out.trim();
}

export function packCss(text, dev = false) {
  if (dev) return text;
  let s = text.replace(/\/\*[\s\S]*?\*\//g, '');
  s = s.replace(/\s+/g, ' ');
  s = s.replace(/\s*([{}:;,>~+])\s*/g, '$1');
  s = s.replace(/;}/g, '}');
  return s.trim();
}
