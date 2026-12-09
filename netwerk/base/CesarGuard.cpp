/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "CesarGuard.h"

#include "mozilla/BasePrincipal.h"
#include "mozilla/Components.h"
#include "nsCOMPtr.h"
#include "nsIPermissionManager.h"
#include "nsIPrincipal.h"
#include "nsIURI.h"
#include "nsLiteralString.h"

namespace mozilla::net {

static OriginAttributes ContainerOriginAttributes(
    const OriginAttributes& aOriginAttributes) {
  OriginAttributes attributes;
  attributes.mUserContextId = aOriginAttributes.mUserContextId;
  return attributes;
}

bool IsCesarGuardIncluded(nsIURI* aURI,
                          const OriginAttributes& aOriginAttributes) {
  if (!aURI) {
    return false;
  }
  RefPtr<BasePrincipal> principal = BasePrincipal::CreateContentPrincipal(
      aURI, ContainerOriginAttributes(aOriginAttributes));
  if (!principal) {
    return false;
  }
  return IsCesarGuardIncluded(principal);
}

bool IsCesarGuardIncluded(nsIPrincipal* aPrincipal) {
  if (!aPrincipal) {
    return false;
  }
  nsCOMPtr<nsIURI> uri;
  if (NS_FAILED(aPrincipal->GetURI(getter_AddRefs(uri))) || !uri) {
    return false;
  }

  RefPtr<BasePrincipal> containerPrincipal =
      BasePrincipal::CreateContentPrincipal(
          uri, ContainerOriginAttributes(aPrincipal->OriginAttributesRef()));
  if (!containerPrincipal) {
    return false;
  }

  nsCOMPtr<nsIPermissionManager> permMgr =
      components::PermissionManager::Service();
  if (!permMgr) {
    return false;
  }

  uint32_t permission = nsIPermissionManager::UNKNOWN_ACTION;
  nsresult rv = permMgr->TestPermissionFromPrincipal(
      containerPrincipal, "cesar-guard"_ns, &permission);
  return NS_SUCCEEDED(rv) && permission == nsIPermissionManager::ALLOW_ACTION;
}

}  // namespace mozilla::net
