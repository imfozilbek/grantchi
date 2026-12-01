import { checkAllLinks } from "./links.js";

const apiUrl = process.env.GRANTCHI_API_URL;
const secret = process.env.GRANTCHI_INGEST_SECRET;
if (!apiUrl || !secret) {
  console.log("GRANTCHI_API_URL / GRANTCHI_INGEST_SECRET not set: nothing to check yet.");
} else {
  console.log(JSON.stringify(await checkAllLinks({ apiUrl, secret, log: console.log })));
}
