import {existsSync} from 'node:fs'
// An explicit path takes precedence. Otherwise let Playwright use its own installation when available.
import {chromium} from 'playwright-core'
export const chromePath=process.env.CHROME_PATH || [chromium.executablePath(),'/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/chromium-browser'].find(p=>existsSync(p))
