/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

add_task(async () => {
  Services.prefs.setBoolPref(
    "network.cookieJarSettings.unblocked_for_testing",
    true
  );
  Services.prefs.setIntPref(
    "network.cookie.cookieBehavior",
    Ci.nsICookieService.BEHAVIOR_ACCEPT
  );
  // Bug 1617611 - Fix all the tests broken by "cookies SameSite=Lax by default"
  Services.prefs.setBoolPref("network.cookie.sameSite.laxByDefault", false);
  Services.prefs.setBoolPref("privacy.container.cesar-security.enabled", true);

  const userContextId = 1;
  Services.prefs.setBoolPref(
    `privacy.container.cesar-security.container-enabled.${userContextId}`,
    true
  );

  const foo = NetUtil.newURI("http://foo.com/foo.html");
  const bar = NetUtil.newURI("http://bar.com/bar.html");

  function createChannel(uri, topUri, containerId) {
    const topPrincipal = Services.scriptSecurityManager.createContentPrincipal(
      topUri,
      { userContextId: containerId }
    );
    return NetUtil.newChannel({
      uri,
      loadingPrincipal: topPrincipal,
      securityFlags: Ci.nsILoadInfo.SEC_ALLOW_CROSS_ORIGIN_SEC_CONTEXT_IS_NULL,
      contentPolicyType: Ci.nsIContentPolicy.TYPE_OTHER,
    }).QueryInterface(Ci.nsIHttpChannelInternal);
  }

  function setCookieAndCount(channel, containerId, expected) {
    Services.cookies.setCookieStringFromHttp(foo, "hot=dog", channel);
    Assert.equal(
      Services.cookies.getCookiesFromHost("foo.com", {
        userContextId: containerId,
      }).length,
      expected
    );
    Services.cookies.removeAll();
  }

  // Third-party cookie writes in a high-security container are rejected.
  setCookieAndCount(createChannel(foo, bar, userContextId), userContextId, 0);

  // An included site for the cookie origin bypasses the rejection, but only in
  // the container it was added to.
  const fooPrincipal = Services.scriptSecurityManager.createContentPrincipal(
    foo,
    { userContextId }
  );
  Services.perms.addFromPrincipal(
    fooPrincipal,
    "cesar-guard",
    Ci.nsIPermissionManager.ALLOW_ACTION
  );
  setCookieAndCount(createChannel(foo, bar, userContextId), userContextId, 1);

  // The same origin is still blocked in another high-security container.
  const otherContainerId = 2;
  Services.prefs.setBoolPref(
    `privacy.container.cesar-security.container-enabled.${otherContainerId}`,
    true
  );
  setCookieAndCount(
    createChannel(foo, bar, otherContainerId),
    otherContainerId,
    0
  );

  // An included site in normal browsing does not leak into a container.
  const normalPrincipal = Services.scriptSecurityManager.createContentPrincipal(
    foo,
    {}
  );
  Services.perms.addFromPrincipal(
    normalPrincipal,
    "cesar-guard",
    Ci.nsIPermissionManager.ALLOW_ACTION
  );
  setCookieAndCount(
    createChannel(foo, bar, otherContainerId),
    otherContainerId,
    0
  );
  Services.perms.removeFromPrincipal(normalPrincipal, "cesar-guard");

  // An included site in the other container allows it there.
  const otherPrincipal = Services.scriptSecurityManager.createContentPrincipal(
    foo,
    {
      userContextId: otherContainerId,
    }
  );
  Services.perms.addFromPrincipal(
    otherPrincipal,
    "cesar-guard",
    Ci.nsIPermissionManager.ALLOW_ACTION
  );
  setCookieAndCount(
    createChannel(foo, bar, otherContainerId),
    otherContainerId,
    1
  );

  // Removing the first container's included site does not affect the other.
  Services.perms.removeFromPrincipal(fooPrincipal, "cesar-guard");
  setCookieAndCount(
    createChannel(foo, bar, otherContainerId),
    otherContainerId,
    1
  );
  setCookieAndCount(createChannel(foo, bar, userContextId), userContextId, 0);

  // First-party cookie writes in a high-security container are allowed.
  setCookieAndCount(createChannel(foo, foo, userContextId), userContextId, 1);

  // The policy only applies while the master pref is enabled.
  Services.prefs.setBoolPref("privacy.container.cesar-security.enabled", false);
  setCookieAndCount(createChannel(foo, bar, userContextId), userContextId, 1);

  // Containers that are not marked as high-security are unaffected.
  Services.prefs.setBoolPref("privacy.container.cesar-security.enabled", true);
  const unarmedContainerId = 3;
  setCookieAndCount(
    createChannel(foo, bar, unarmedContainerId),
    unarmedContainerId,
    1
  );

  Services.perms.removeFromPrincipal(otherPrincipal, "cesar-guard");
  Services.prefs.clearUserPref("privacy.container.cesar-security.enabled");
  Services.prefs.clearUserPref(
    `privacy.container.cesar-security.container-enabled.${userContextId}`
  );
  Services.prefs.clearUserPref(
    `privacy.container.cesar-security.container-enabled.${otherContainerId}`
  );
  Services.prefs.clearUserPref("network.cookie.cookieBehavior");
  Services.prefs.clearUserPref("network.cookie.sameSite.laxByDefault");
  Services.prefs.clearUserPref(
    "network.cookieJarSettings.unblocked_for_testing"
  );
});
