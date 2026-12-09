/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

var { AppConstants } = ChromeUtils.importESModule(
  "resource://gre/modules/AppConstants.sys.mjs"
);

const DEFAULT_FAVICON = "chrome://global/skin/icons/defaultFavicon.svg";
const PERMISSION_TYPE = "cesar-guard";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  PlacesUtils: "resource://gre/modules/PlacesUtils.sys.mjs",
});

const gCesarGuardIncludedSites = {
  _permissions: new Map(),
  _permissionsToAdd: new Map(),
  _permissionsToDelete: new Map(),

  onLoad() {
    document.mozSubdialogReady = this.init();
  },

  async init() {
    const params = window.arguments?.[0] ?? {};
    this._userContextId = params.userContextId ?? 0;
    if (params.containerName) {
      document.l10n.setAttributes(
        document.documentElement,
        "cesar-guard-includes-window-container",
        { containerName: params.containerName }
      );
    }

    this._list = document.getElementById("permissionsBox");
    this._removeButton = document.getElementById("removePermission");
    this._removeAllButton = document.getElementById("removeAllPermissions");
    this._btnAllow = document.getElementById("btnAllow");
    this._urlField = document.getElementById("url");

    document.addEventListener("dialogaccept", () => this.onApplyChanges());

    this._list.addEventListener("select", () => this.onPermissionSelect());
    this._list.addEventListener("keypress", event =>
      this.onPermissionKeyPress(event)
    );
    this._urlField.addEventListener("input", () => this.onHostInput());
    this._urlField.addEventListener("keypress", event => {
      if (event.keyCode == KeyEvent.DOM_VK_RETURN && !this._btnAllow.disabled) {
        event.preventDefault();
        this.addPermission();
      }
    });
    window.addEventListener("keypress", event => {
      if (
        event.keyCode == KeyEvent.DOM_VK_RETURN &&
        document.activeElement == this._urlField
      ) {
        event.preventDefault();
      }
    });
    document
      .getElementById("btnAllow")
      .addEventListener("click", () => this.addPermission());
    this._removeButton.addEventListener("click", () =>
      this.onPermissionDelete()
    );
    this._removeAllButton.addEventListener("click", () =>
      this.onAllPermissionsDelete()
    );

    this._loadPermissions();
    this.buildPermissionsList();
    this._urlField.focus();
  },

  _containerOriginAttributes() {
    return { userContextId: this._userContextId };
  },

  _permissionBelongsToContainer(permission) {
    return (
      (permission.principal.originAttributes.userContextId ?? 0) ===
      this._userContextId
    );
  },

  _loadPermissions() {
    this._permissions.clear();
    for (let permission of Services.perms.getAllByTypes([PERMISSION_TYPE])) {
      if (permission.capability != Ci.nsIPermissionManager.ALLOW_ACTION) {
        continue;
      }
      if (!this._permissionBelongsToContainer(permission)) {
        continue;
      }
      this._addPermissionToList(permission);
    }
    this._removeHttpDuplicates();
  },

  _removeHttpDuplicates() {
    for (let [origin, permission] of this._permissions) {
      if (!origin.startsWith("http://")) {
        continue;
      }
      let httpsOrigin = "https://" + origin.slice("http://".length);
      if (!this._permissions.has(httpsOrigin)) {
        continue;
      }
      this._permissions.delete(origin);
      if (!this._permissionsToAdd.delete(origin)) {
        this._permissionsToDelete.set(origin, permission.principal);
      }
    }
  },

  _addPermissionToList(permission) {
    this._permissions.set(permission.principal.origin, {
      origin: permission.principal.origin,
      principal: permission.principal,
    });
  },

  _addNewPrincipalToList(list, uri) {
    if (uri.host?.includes("*")) {
      throw new Error("Wildcard in host");
    }
    list.push(
      Services.scriptSecurityManager.createContentPrincipal(
        uri,
        this._containerOriginAttributes()
      )
    );
    list[list.length - 1].origin;
  },

  addPermission() {
    let input_url = this._urlField.value.trim();
    if (!input_url) {
      return;
    }

    let principals = [];
    try {
      try {
        let uri = Services.io.newURI(input_url);
        if (uri instanceof Ci.nsIURL && uri.host.includes("*")) {
          throw new Error("Wildcard in host");
        }
        let principal = Services.scriptSecurityManager.createContentPrincipal(
          uri,
          this._containerOriginAttributes()
        );
        if (principal.origin.startsWith("moz-nullprincipal:")) {
          throw new Error("Null principal");
        }
        principals.push(principal);
      } catch (ex) {
        if (
          input_url.startsWith("http://") ||
          input_url.startsWith("https://")
        ) {
          throw ex;
        }
        this._addNewPrincipalToList(
          principals,
          Services.io.newURI("https://" + input_url)
        );
      }
    } catch (ex) {
      document.l10n
        .formatValues([
          { id: "cesar-guard-includes-invalid-title" },
          { id: "cesar-guard-includes-invalid-message" },
        ])
        .then(([title, message]) => {
          Services.prompt.alert(window, title, message);
        });
      return;
    }

    for (let principal of principals) {
      let origin = principal.origin;
      this._permissionsToDelete.delete(origin);
      if (!this._permissions.has(origin)) {
        this._permissionsToAdd.set(origin, principal);
      }
      this._permissions.set(origin, { origin, principal });
    }

    this._removeHttpDuplicates();
    this.buildPermissionsList();
    this._urlField.value = "";
    this._urlField.focus();
  },

  onPermissionDelete() {
    let richlistitem = this._list.selectedItem;
    if (!richlistitem) {
      return;
    }
    let origin = richlistitem.getAttribute("origin");
    let permission = this._permissions.get(origin);
    if (!permission) {
      return;
    }

    if (!this._permissionsToAdd.delete(origin)) {
      this._permissionsToDelete.set(origin, permission.principal);
    }
    this._permissions.delete(origin);

    this.buildPermissionsList();
  },

  onAllPermissionsDelete() {
    for (let [origin, permission] of this._permissions) {
      if (!this._permissionsToAdd.delete(origin)) {
        this._permissionsToDelete.set(origin, permission.principal);
      }
    }
    this._permissions.clear();
    this.buildPermissionsList();
  },

  onPermissionSelect() {
    this._setRemoveButtonState();
  },

  onPermissionKeyPress(event) {
    if (!this._list.selectedItem) {
      return;
    }
    if (
      event.keyCode == KeyEvent.DOM_VK_DELETE ||
      (AppConstants.platform == "macosx" &&
        event.keyCode == KeyEvent.DOM_VK_BACK_SPACE)
    ) {
      this.onPermissionDelete();
      event.preventDefault();
    }
  },

  onHostInput() {
    this._btnAllow.disabled = !this._urlField.value.trim();
  },

  _setRemoveButtonState() {
    let hasSelection = this._list.selectedIndex >= 0;
    this._removeButton.disabled = !hasSelection;
    this._removeAllButton.disabled = this._list.itemCount == 0;
  },

  onApplyChanges() {
    for (let principal of this._permissionsToDelete.values()) {
      Services.perms.removeFromPrincipal(principal, PERMISSION_TYPE);
    }
    for (let principal of this._permissionsToAdd.values()) {
      Services.perms.addFromPrincipal(
        principal,
        PERMISSION_TYPE,
        Ci.nsIPermissionManager.ALLOW_ACTION,
        Ci.nsIPermissionManager.EXPIRE_NEVER
      );
    }
  },

  _createPermissionListItem(permission) {
    let richlistitem = document.createXULElement("richlistitem");
    richlistitem.setAttribute("origin", permission.origin);

    let row = document.createXULElement("hbox");
    row.setAttribute("style", "flex: 1");

    let icon = document.createXULElement("image");
    icon.setAttribute("class", "website-icon");
    icon.setAttribute("src", DEFAULT_FAVICON);
    row.appendChild(icon);
    this._setSiteIcon(permission.principal.originNoSuffix, icon);

    let hbox = document.createXULElement("hbox");
    hbox.setAttribute("class", "website-name");
    hbox.setAttribute("style", "flex: 3 3; width: 0");
    let website = document.createXULElement("label");
    website.setAttribute("class", "website-name-value");
    website.setAttribute("value", permission.principal.originNoSuffix);
    hbox.appendChild(website);
    row.appendChild(hbox);

    hbox = document.createXULElement("hbox");
    hbox.setAttribute("class", "website-name");
    hbox.setAttribute("style", "flex: 1; width: 0");
    let status = document.createXULElement("label");
    status.setAttribute("class", "website-capability-value");
    document.l10n.setAttributes(status, "cesar-guard-includes-status-included");
    hbox.appendChild(status);
    row.appendChild(hbox);

    richlistitem.appendChild(row);
    return richlistitem;
  },

  async _setSiteIcon(origin, icon) {
    let iconURI;
    try {
      iconURI = Services.io.newURI(origin);
    } catch {
      return;
    }
    let favicon = await lazy.PlacesUtils.favicons
      .getFaviconForPage(iconURI)
      .catch(() => null);
    if (favicon) {
      icon.setAttribute("src", `page-icon:${origin}`);
    }
  },

  buildPermissionsList() {
    for (let item of this._list.querySelectorAll("richlistitem")) {
      item.remove();
    }

    let permissions = Array.from(this._permissions.values()).sort((a, b) =>
      a.origin.localeCompare(b.origin)
    );
    let frag = document.createDocumentFragment();
    for (let permission of permissions) {
      frag.appendChild(this._createPermissionListItem(permission));
    }
    this._list.appendChild(frag);

    this._setRemoveButtonState();
  },
};

window.addEventListener("load", () => {
  gCesarGuardIncludedSites.onLoad();
});
