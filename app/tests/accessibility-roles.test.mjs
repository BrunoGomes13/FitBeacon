import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { URL, fileURLToPath } from 'node:url';

// Valores aceitos pelo React Native no Android (ReactAccessibilityDelegate.AccessibilityRole).
// "status" NÃO existe: usá-lo derruba o app com "Invalid accessibility role value".
const VALID_ROLES = new Set([
  'none', 'button', 'dropdownlist', 'togglebutton', 'link', 'search', 'image', 'imagebutton',
  'keyboardkey', 'text', 'adjustable', 'summary', 'header', 'alert', 'checkbox', 'combobox',
  'menu', 'menubar', 'menuitem', 'progressbar', 'radio', 'radiogroup', 'scrollbar',
  'spinbutton', 'switch', 'tab', 'tablist', 'timer', 'list', 'toolbar', 'grid', 'pager',
  'scrollview', 'horizontalscrollview', 'viewgroup', 'webview', 'drawerlayout',
  'slidingdrawer', 'iconmenu',
]);

const appRoot = fileURLToPath(new URL('..', import.meta.url));

function listTsx(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name === 'node_modules' || name === 'android' || name === 'ios' || name === '.expo') return [];
    return statSync(path).isDirectory() ? listTsx(path) : path.endsWith('.tsx') ? [path] : [];
  });
}

test('todos os accessibilityRole do app existem no Android', () => {
  const invalid = [];

  for (const file of [...listTsx(join(appRoot, 'app')), ...listTsx(join(appRoot, 'src'))]) {
    const source = readFileSync(file, 'utf8');
    const attribute = /accessibilityRole\s*=\s*(?:"([a-z]+)"|\{([^}]*)\})/g;

    for (const match of source.matchAll(attribute)) {
      const roles = match[1] ? [match[1]] : [...match[2].matchAll(/['"]([a-z]+)['"]/g)].map((m) => m[1]);
      for (const role of roles) {
        if (!VALID_ROLES.has(role)) invalid.push(`${file.replace(appRoot, '')}: "${role}"`);
      }
    }
  }

  assert.deepEqual(invalid, [], `accessibilityRole inválido no Android: ${invalid.join(', ')}`);
});
