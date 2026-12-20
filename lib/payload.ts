import "server-only"
import config from "@payload-config"
import { getPayload } from "payload"

/** Cliente de Payload (Local API). `getPayload` ya memoriza la instancia. */
export const getPayloadClient = () => getPayload({ config })
