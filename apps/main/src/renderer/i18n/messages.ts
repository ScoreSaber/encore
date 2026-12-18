import type { AbstractIntlMessages } from 'use-intl/core';

import en from './en.json';
import ru from './ru.json';
import zhCN from './zh-CN.json';

export type Messages = typeof en;

function fillBlanks(messages: AbstractIntlMessages, english: AbstractIntlMessages) {
   for (const [key, fallback] of Object.entries(english)) {
      const value = messages[key];
      if (value instanceof Object) {
         if (fallback instanceof Object) fillBlanks(value, fallback);
      } else if (!value?.trim()) messages[key] = fallback;
   }
}

function withEnglishFallback(translations: Messages) {
   const messages = structuredClone(translations);
   fillBlanks(messages, en);
   return messages;
}

export const messagesByLocale = {
   en,
   ru: withEnglishFallback(ru),
   'zh-CN': withEnglishFallback(zhCN)
};
