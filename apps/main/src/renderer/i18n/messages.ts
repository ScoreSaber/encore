import en from './en.json';
import zhCN from './zh-CN.json';

export type Messages = typeof en;

export const messagesByLocale = {
   en,
   'zh-CN': {
      ...zhCN,
      installs: { ...en.installs, ...zhCN.installs, mirror: { ...en.installs.mirror, ...zhCN.installs.mirror } },
      launch: { ...zhCN.launch, choice: { ...en.launch.choice, ...zhCN.launch.choice } },
      maps: { ...en.maps, ...zhCN.maps, sync: { ...en.maps.sync, ...zhCN.maps.sync } },
      mods: { ...en.mods, ...zhCN.mods },
      problems: { ...en.problems, ...zhCN.problems },
      settings: { ...zhCN.settings, remote: { ...en.settings.remote, ...zhCN.settings.remote } },
      targets: { ...en.targets, ...zhCN.targets }
   }
};
