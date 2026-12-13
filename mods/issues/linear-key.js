import * as fs from "fs/promises";
import { appHome } from "herdr";

// Where the Linear personal API key lives in 1Password. data/issues/linear.json
// can name another secret reference: { "key": "op://Vault/Item/field" }.
export const DEFAULT_REF = "op://Personal/Linear API Key/credential";
const config = () => `${appHome()}/data/issues/linear.json`;
export const keyRef = async () => (await fs.readFile(config(), "utf8").then(JSON.parse).catch(() => ({}))).key ?? DEFAULT_REF;
