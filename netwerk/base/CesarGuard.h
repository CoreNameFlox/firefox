/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef mozilla_net_CesarGuard_h
#define mozilla_net_CesarGuard_h

#include "mozilla/OriginAttributes.h"

class nsIPrincipal;
class nsIURI;

namespace mozilla::net {

// A high-security container is an opt-in user context (container) that is
// subject to stricter network policies: third-party cookies are rejected,
// HTTPS-Only is enforced and mixed content is blocked. Containers are marked
// through the per-container pref below, mirroring the SSO per-container prefs.
inline bool IsCesarGuard(uint32_t aUserContextId) {
  return OriginAttributes::IsCesarGuardContainer(aUserContextId);
}

inline bool IsCesarGuard(const OriginAttributes& aOriginAttributes) {
  return IsCesarGuard(aOriginAttributes.mUserContextId);
}

// CesarGuard turns on for a site in a container only if "cesar-guard" is set
// to ALLOW_ACTION. Everything is scoped to a single user context—containers
// don't share notes, so a pass in one won't get you into another.
bool IsCesarGuardIncluded(nsIURI* aURI,
                          const OriginAttributes& aOriginAttributes);
bool IsCesarGuardIncluded(nsIPrincipal* aPrincipal);

}

#endif
