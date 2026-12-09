/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

import { Preferences } from "chrome://global/content/preferences/Preferences.mjs";
import { SettingGroupManager } from "chrome://browser/content/preferences/config/SettingGroupManager.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  ContextualIdentityService:
    "moz-src:///toolkit/components/contextualidentity/ContextualIdentityService.sys.mjs",
});

Preferences.addAll([
  { id: "privacy.container.cesar-security.enabled", type: "bool" },
]);

Preferences.addSetting(
  class extends Preferences.Setting {
    static id = "cesarGuardMasterEnabled";
    static pref = "privacy.container.cesar-security.enabled";
  }
);

const containerSubItems = [];

for (const identity of lazy.ContextualIdentityService.getPublicIdentities()) {
  const userContextId = identity.userContextId;
  const containerName =
    lazy.ContextualIdentityService.getUserContextLabel(userContextId);
  const prefName = `privacy.container.cesar-security.container-enabled.${userContextId}`;
  const settingId = `cesarGuardContainer_${userContextId}`;
  const includedSitesSettingId = `cesarGuardIncludedSites_${userContextId}`;

  Preferences.addAll([{ id: prefName, type: "bool" }]);
  Preferences.addSetting(
    class extends Preferences.Setting {
      static id = settingId;
      static pref = prefName;
    }
  );

  Preferences.addSetting({
    id: includedSitesSettingId,
    onUserClick() {
      window.gSubDialog.open(
        "chrome://browser/content/preferences/dialogs/cesarGuardIncludedSites.xhtml",
        { features: "resizable=yes" },
        { userContextId, containerName }
      );
    },
  });

  containerSubItems.push({
    id: settingId,
    l10nId: "cesar-guard-container-item",
    l10nArgs: { containerName },
    items: [
      {
        id: includedSitesSettingId,
        l10nId: "cesar-guard-includes-button",
        control: "moz-box-button",
      },
    ],
  });
}

SettingGroupManager.registerGroups({
  cesarGuard: {
    l10nId: "sentinel-cesarguard-group",
    headingLevel: 2,
    items: [
      {
        id: "cesarGuardMasterEnabled",
        l10nId: "cesar-guard-enable-checkbox",
        items: containerSubItems,
      },
    ],
  },
  storagePartitioning: {
    l10nId: "sentinel-partitioning-group",
    headingLevel: 2,
    items: [],
  },
});
