import { chromium } from 'playwright-core'
export const CHROME = process.env.CHROME_PATH || '/usr/bin/google-chrome'
export const launch = (args = []) => chromium.launch({ executablePath: CHROME, args })
