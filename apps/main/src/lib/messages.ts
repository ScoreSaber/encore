import type { MessageKeys, NestedKeyOf } from 'use-intl/core';

import { defaultLocale } from '@/renderer/i18n/config';
import { messagesByLocale, type Messages } from '@/renderer/i18n/messages';

type MessageValues = Record<string, string | number | Date>;
type MessageTree = { [key: string]: string | MessageTree };

function flattenMessages(tree: MessageTree, prefix = '', into = new Map<string, string>()) {
   for (const [key, node] of Object.entries(tree)) {
      const path = prefix + key;
      if (node instanceof Object) flattenMessages(node, `${path}.`, into);
      else into.set(path, node);
   }
   return into;
}

function findMatchingBrace(input: string, openIndex: number) {
   let depth = 0;
   for (let index = openIndex; index < input.length; index++) {
      const char = input[index];
      if (char === '{') depth++;
      else if (char === '}') {
         depth--;
         if (depth === 0) return index;
      }
   }
   return -1;
}

function parseBranches(body: string) {
   const branches = new Map<string, string>();
   let index = 0;
   while (index < body.length) {
      while (index < body.length && body.charCodeAt(index) <= 32) index++;
      if (index >= body.length) break;
      const keyStart = index;
      while (index < body.length && body.charCodeAt(index) > 32 && body[index] !== '{') index++;
      const key = body.slice(keyStart, index);
      while (index < body.length && body.charCodeAt(index) <= 32) index++;
      if (body[index] !== '{') break;
      const close = findMatchingBrace(body, index);
      if (close === -1) break;
      branches.set(key, body.slice(index + 1, close));
      index = close + 1;
   }
   return branches;
}

function formatMessage(template: string, values: MessageValues | undefined, pluralCount?: string) {
   let output = '';
   let index = 0;
   while (index < template.length) {
      const char = template[index];
      if (char === "'") {
         const next = template[index + 1];
         if (next === "'") {
            output += "'";
            index += 2;
            continue;
         }
         if (next === '{' || next === '}' || (pluralCount !== undefined && next === '#')) {
            index++;
            while (index < template.length) {
               if (template[index] === "'") {
                  if (template[index + 1] === "'") {
                     output += "'";
                     index += 2;
                  } else {
                     index++;
                     break;
                  }
               } else {
                  output += template[index++];
               }
            }
            continue;
         }
         output += char;
         index++;
         continue;
      }
      if (char === '#' && pluralCount !== undefined) {
         output += pluralCount;
         index++;
         continue;
      }
      if (char === '{') {
         const close = findMatchingBrace(template, index);
         if (close === -1) {
            output += template.slice(index);
            break;
         }
         const expression = template.slice(index + 1, close);
         const firstComma = expression.indexOf(',');
         if (firstComma === -1) {
            const name = expression.trim();
            const value = values?.[name];
            output += value === undefined ? `{${expression}}` : String(value);
         } else {
            const name = expression.slice(0, firstComma).trim();
            const rest = expression.slice(firstComma + 1);
            const secondComma = rest.indexOf(',');
            const kind = (secondComma === -1 ? rest : rest.slice(0, secondComma)).trim();
            const body = secondComma === -1 ? '' : rest.slice(secondComma + 1);
            const branches = parseBranches(body);
            const raw = values?.[name];
            if (kind === 'plural') {
               const count = Number(raw);
               const branch = branches.get(`=${count}`) ?? branches.get(count === 1 ? 'one' : 'other') ?? branches.get('other');
               output += branch === undefined ? `{${expression}}` : formatMessage(branch, values, String(raw ?? ''));
            } else if (kind === 'select') {
               const key = raw === undefined ? '' : String(raw);
               const branch = branches.get(key) ?? branches.get('other');
               output += branch === undefined ? `{${expression}}` : formatMessage(branch, values, pluralCount);
            } else {
               output += raw === undefined ? `{${expression}}` : String(raw);
            }
         }
         index = close + 1;
         continue;
      }
      output += char;
      index++;
   }
   return output;
}

const messages = flattenMessages(messagesByLocale[defaultLocale]);

export function translate(key: MessageKeys<Messages, NestedKeyOf<Messages>>, values?: MessageValues) {
   const template = messages.get(key);
   return template === undefined ? key : formatMessage(template, values);
}

export function translateProblem(key: ProblemCode, values?: MessageValues) {
   const template = messages.get(`problems.${key}`);
   return template === undefined ? `problems.${key}` : formatMessage(template, values);
}

export type ProblemCode = MessageKeys<Messages['problems'], NestedKeyOf<Messages['problems']>>;
