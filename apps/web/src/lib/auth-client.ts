import { createAuthClient } from "better-auth/react";

import { getApiBaseUrl } from "@/lib/api-url";

export const authClient = createAuthClient({
  baseURL: `${getApiBaseUrl()}/api/auth`,
});
