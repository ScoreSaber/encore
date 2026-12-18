function isControlCodeUnit(code: number) {
   return code <= 0x1f || (code >= 0x7f && code <= 0x9f);
}

export function hasControlCharacter(value: string) {
   for (let index = 0; index < value.length; index += 1) {
      if (isControlCodeUnit(value.charCodeAt(index))) return true;
   }
   return false;
}

export function replaceControlCharacters(value: string, replacement: string) {
   let output = '';
   let start = 0;
   for (let index = 0; index < value.length; index += 1) {
      if (!isControlCodeUnit(value.charCodeAt(index))) continue;
      output += value.slice(start, index) + replacement;
      start = index + 1;
   }
   return start === 0 ? value : output + value.slice(start);
}
