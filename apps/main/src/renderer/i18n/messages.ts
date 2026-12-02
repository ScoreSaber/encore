import en from './en.json';
import ru from './ru.json';
import zhCN from './zh-CN.json';

export type Messages = typeof en;

export const messagesByLocale = {
   en,
   ru,
   'zh-CN': zhCN
};
