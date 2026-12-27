/**
 * @copyright Ruuvi Innovations Ltd, license BSD-3-Clause.
 */

import { readFileSync } from 'node:fs'
import { expect } from 'chai'
import puppeteer from 'puppeteer'
import { ECDH } from '../../src/crypto.mjs'
import { UiScript } from '../../scripts/ruuvi_gw_ui_script.js'
import logger from '../../scripts/ruuvi_gw_ui_logger.js'

// Use a documentation IP over HTTP. Every response, including the document,
// comes from the local build or a fixture. Never forward a request.
const origin = 'http://192.0.2.1'
const start = '#page-welcome-button-get-started'
const settings = {
  fw_ver: 'v1.17.7', nrf52_fw_ver: 'v2.0.0', gw_mac: 'AA:BB:CC:DD:EE:FF',
  use_eth: true, remote_cfg_use: false, lan_auth_type: 'lan_auth_default',
  use_http_ruuvi: true, use_http: false, use_http_stat: true, http_stat_url: 'https://network.ruuvi.com/status',
  use_mqtt: false, mqtt_disable_retained_messages: false, mqtt_transport: 'TCP',
  mqtt_server: '', mqtt_port: 1883, mqtt_user: '', mqtt_prefix: '', mqtt_client_id: '',
  auto_update_cycle: 'regular', ntp_use: true, company_use_filtering: true,
  scan_default: true, scan_coded_phy: false, scan_1mbit_phy: true, scan_2mbit_phy: true,
  scan_channel_37: true, scan_channel_38: true, scan_channel_39: true
}

function json (data, status = 200, headers = {}) {
  return { status, headers, contentType: 'application/json', body: JSON.stringify(data) }
}

function asset (path) {
  const contentType = { '/': 'text/html', '/bundle.js': 'text/javascript' }[path] || 'application/octet-stream'
  const file = path === '/' ? '/index.html' : path
  return { contentType, body: readFileSync(new URL('../../build' + file, import.meta.url)) }
}

describe('Offline wizard navigation', function () {
  this.timeout(20000)
  let browser
  let page
  let requests
  let events
  let errors
  let writes
  let expectedLoads
  const originalSilent = logger.silent

  before(async () => {
    logger.silent = true
    browser = await puppeteer.launch({ headless: true, pipe: true,
      args: ['--no-proxy-server', '--disable-background-networking', '--disable-component-update'] })
  })

  after(async () => {
    logger.silent = originalSilent
    await browser?.close()
  })

  beforeEach(async () => {
    requests = []
    events = []
    errors = []
    writes = []
    expectedLoads = 1
    page = await browser.newPage()
    page.setDefaultTimeout(5000)
    await page.setCacheEnabled(false)
    await page.setOfflineMode(true)
    await page.setRequestInterception(true)
    page.on('pageerror', error => errors.push(error.message))
    page.on('dialog', dialog => {
      errors.push(dialog.message())
      void dialog.dismiss()
    })
    page.on('console', message => {
      if (/Warning: startCheckStatus|Another fetch_json is active|Timeout handler is already active/.test(message.text())) {
        errors.push(message.text())
      }
      const event = message.text().match(/page-\w+: on(?:Show|Hide)/)
      if (event) events.push(event[0])
    })
  })

  afterEach(async () => {
    await page.close()
    expect(errors).to.deep.equal([])
    expect(requests.filter(r => !r.startsWith('GET '))).to.deep.equal(writes)
    for (const path of ['/', '/bundle.js', '/auth']) {
      expect(requests.filter(r => r === 'GET ' + path), path).to.have.length(expectedLoads)
    }
  })

  async function open ({ hash = '', lan = false, status = 200, config = {}, progress = false, previous = false } = {}) {
    const headers = { 'Ruuvi-Ecdh-Pub-Key': new ECDH().getPublicKey('base64') }
    if (status === 401) {
      headers['WWW-Authenticate'] = 'x-ruuvi-interactive realm="Gateway" challenge="test" session_cookie="COOKIE" session_id="test"'
    }
    const auth = { gateway_name: 'RuuviGatewayEEFF', lan, lan_auth_type: { 200: 'lan_auth_allow',
      401: 'lan_auth_default', 403: 'lan_auth_deny' }[status] }
    const responses = {
      'GET /auth': json(auth, status, headers),
      'POST /auth': json(auth, 200, previous ? { 'Ruuvi-prev-url': '/previous-page' } : {}),
      'GET /previous-page': { contentType: 'text/html', body: '<p id="previous">Previous page</p>' },
      'GET /ruuvi.json': json({ ...settings, ...config }),
      'GET /status.json': json(progress ? { extra: { fw_updating: 1, percentage: 35 } } : { urc: 2 }),
      'DELETE /connect.json': json({}),
      'GET /firmware_update.json': json({ latest: { version: settings.fw_ver, url: 'https://example.org/fw' } }),
      'GET /validate_url': json({ status: 200 }),
      'GET /history': json({ data: { tags: {} } }),
      'POST /bluetooth_scanning.json': json({}),
      'POST /ruuvi.json': json({})
    }
    page.on('request', request => {
      const url = new URL(request.url())
      if (url.protocol === 'data:') return
      const key = request.method() + ' ' + url.pathname
      requests.push(key)
      if (url.origin === origin && responses[key]) return void request.respond(responses[key])
      if (url.origin === origin && /^GET \/(bundle\.js|favicon\.ico|images\/beaver\.jpg|[a-f0-9]+\.woff2?)?$/.test(key)) {
        return void request.respond(asset(url.pathname))
      }
      errors.push('Unexpected request ' + key)
      void request.abort()
    })
    await page.goto(origin + '/' + hash)
  }

  async function checkPage (hash) {
    await page.waitForSelector(hash, { visible: true })
    expect(page.url()).to.equal(origin + '/' + hash)
    expect(await page.evaluate(() => Array.from(document.querySelectorAll('section'))
        .filter(section => section.getClientRects().length).map(section => '#' + section.id))).to.deep.equal([hash])
  }

  async function getStarted () {
    await page.waitForSelector(start + ':not(.disable-click)', { visible: true })
    const script = new UiScript({ pages: [{ page: '#page-welcome', steps: [
      { do: 'clickButton "' + start + '"', params: { preClickDelay: 0, postClickDelay: 0 } }
    ] }] })
    await script.pages[0].execute(browser, page)
    await checkPage('#page-network_type')
  }

  async function simulateFragmentReload () {
    await page.evaluateOnNewDocument(() => {
      // Chrome's Navigation API distinguishes direct fragment navigation
      // from Back/Forward, which also fire hashchange. Limit reloads to one.
      window.navigation.addEventListener('navigate', event => {
        if (event.hashChange && event.navigationType !== 'traverse' && !sessionStorage.getItem('reloaded')) {
          sessionStorage.setItem('reloaded', 'yes')
          setTimeout(() => window.location.replace('/'), 0)
        }
      })
    })
  }

  it('simulates a reload for a direct Location fragment change', async () => {
    await simulateFragmentReload()
    await open()
    await checkPage('#page-welcome')
    expectedLoads++
    await Promise.all([
      page.waitForResponse(response => response.url() === origin + '/auth'),
      page.evaluate(() => window.location.replace('#page-network_type'))
    ])
    await checkPage('#page-welcome')
    expect(await page.evaluate(() => sessionStorage.getItem('reloaded'))).to.equal('yes')
  })

  for (const hash of ['', '#page-welcome']) {
    it('starts once and keeps polling through Next and Back from /' + hash, async () => {
      await simulateFragmentReload()
      await open({ hash })
      await page.waitForSelector(start + ':not(.disable-click)', { visible: true })
      await page.evaluate(() => {
        window.dispatchEvent(new window.Event('load'))
        window.dispatchEvent(new PopStateEvent('popstate'))
      })
      await page.waitForResponse(response => response.url() === origin + '/status.json' &&
          requests.filter(r => r === 'GET /status.json').length >= 3)
      await checkPage('#page-welcome')
      await getStarted()
      await page.click('#page-network_type-button-back')
      await checkPage('#page-welcome')
      await page.goForward()
      await checkPage('#page-network_type')
      await page.goBack()
      await checkPage('#page-welcome')
      await page.waitForResponse(origin + '/status.json')
      expect(requests.filter(r => r === 'GET /ruuvi.json')).to.have.length(1)
      expect(events).to.deep.equal([
        'page-welcome: onShow', 'page-welcome: onHide', 'page-network_type: onShow',
        'page-network_type: onHide', 'page-welcome: onShow', 'page-welcome: onHide',
        'page-network_type: onShow', 'page-network_type: onHide', 'page-welcome: onShow'
      ])
    })
  }

  it('shows Internet Connection and Ethernet once per transition, including Back and Forward', async () => {
    // Entering Ethernet intentionally disconnects the current test connection.
    writes.push('DELETE /connect.json')
    await page.setViewport({ width: 428, height: 450 })
    await open()
    const length = await page.evaluate(() => history.length)
    await getStarted()
    await page.waitForFunction(() => window.scrollY === 0)
    await page.click('#page-network_type-button-continue')
    await checkPage('#page-ethernet_connection')
    await page.locator('#page-ethernet_connection-button-back').click()
    await checkPage('#page-network_type')
    await page.goBack()
    await checkPage('#page-welcome')
    await page.waitForFunction(() => window.scrollY === 0)
    await page.goForward()
    await checkPage('#page-network_type')
    expect(await page.evaluate(() => history.length)).to.equal(length + 2)
    expect(events).to.deep.equal([
      'page-welcome: onShow', 'page-welcome: onHide', 'page-network_type: onShow',
      'page-network_type: onHide', 'page-ethernet_connection: onShow',
      'page-ethernet_connection: onHide', 'page-network_type: onShow',
      'page-network_type: onHide', 'page-welcome: onShow', 'page-welcome: onHide', 'page-network_type: onShow'
    ])
  })

  async function submitLogin () {
    writes.push('POST /auth')
    await checkPage('#page-auth')
    const length = await page.evaluate(() => history.length)
    await page.type('#auth-pass', 'fixture')
    await page.click('#auth-button-login')
    return length
  }

  it('replaces a LAN login with Welcome and skips network changes', async () => {
    await open({ lan: true, status: 401, hash: '#page-auth' })
    const length = await submitLogin()
    await getStarted()
    await page.waitForSelector('#page-network_type-button-skip', { visible: true })
    expect(await page.evaluate(() => history.length)).to.equal(length + 1)
  })

  it('follows a real Ruuvi-prev-url redirect after login without starting the wizard', async () => {
    await open({ lan: true, status: 401, hash: '#auth', previous: true })
    await submitLogin()
    await page.waitForSelector('#previous', { visible: true })
    expect(page.url()).to.equal(origin + '/previous-page')
    expect(requests).not.to.include('GET /ruuvi.json')
    expect(requests).not.to.include('GET /status.json')
  })

  for (const status of [200, 403]) {
    it('keeps #auth access on the LAN authentication screen for HTTP ' + status, async () => {
      await open({ lan: true, status, hash: '#auth' })
      await checkPage('#page-auth')
      await page.waitForSelector(status === 200 ? '#auth-button-home' : '#auth-reconfigure', { visible: true })
      await page.waitForSelector('#auth-user_login', { hidden: true })
      expect(requests).not.to.include('GET /ruuvi.json')
      expect(requests).not.to.include('GET /status.json')
    })
  }

  it('opens firmware progress from the first status and keeps polling', async () => {
    await open({ progress: true })
    await checkPage('#page-software_update_progress')
    await page.waitForResponse(origin + '/status.json')
    expect(events).to.deep.equal(['page-welcome: onShow', 'page-welcome: onHide', 'page-software_update_progress: onShow'])
  })

  async function openRemoteConfig (config, status = 200) {
    await open({ lan: true, config, status })
    if (status === 401) await submitLogin()
    await getStarted()
    await page.locator('#page-network_type-button-skip').click()
    await checkPage('#page-software_update')
    await page.waitForSelector('#software_update-status-ok-already_latest', { visible: true })
    await page.click('#page-software_update-button-continue')
    await checkPage('#page-remote_cfg')
  }

  it('keeps the parent page active for help and returns from the SSL storage section', async () => {
    await openRemoteConfig({ remote_cfg_use: true, remote_cfg_url: 'https://example.org',
      remote_cfg_auth_type: 'none', remote_cfg_refresh_interval_minutes: 0, remote_cfg_use_ssl_server_cert: true })
    const popup = '#popup-info-icon-button-remote_cfg'
    const before = events.slice()
    await page.click('#page-remote_cfg .info-icon-button')
    await page.waitForSelector(popup, { visible: true })
    expect(page.url()).to.equal(origin + '/' + popup)
    await page.click(popup + ' .info-icon-popup-close')
    await page.waitForSelector(popup, { hidden: true })
    await page.goForward()
    await page.waitForSelector(popup, { visible: true })
    await page.goBack()
    await checkPage('#page-remote_cfg')
    expect(events).to.deep.equal(before)
    await page.click('#remote_cfg-button_upload_server_cert')
    await checkPage('#section-init_ssl_storage')
    await page.click('#section-init_ssl_storage-button-close')
    await checkPage('#page-remote_cfg')
    expect(events.slice(before.length)).to.deep.equal(['page-remote_cfg: onHide', 'page-remote_cfg: onShow'])
  })

  async function openCloudOptions (config, status) {
    await openRemoteConfig(config, status)
    await page.click('#page-remote_cfg-button-continue')
    await checkPage('#page-update_schedule')
    await page.click('#page-update_schedule-button-continue')
    await checkPage('#page-settings_lan_auth')
    await page.click('#page-lan_auth_type-button-continue')
    await checkPage('#page-cloud_options')
  }

  async function finish (button) {
    writes.push('POST /ruuvi.json')
    const length = await page.evaluate(() => history.length)
    await Promise.all([
      page.waitForResponse(response => response.request().method() === 'POST' && response.url() === origin + '/ruuvi.json'),
      page.click(button)
    ])
    await checkPage('#page-finished')
    expect(await page.evaluate(() => history.length)).to.equal(length + 1)
  }

  it('saves once on Finish and blocks Back without another history entry or save', async () => {
    await openCloudOptions()
    await finish('#page-cloud_options-button-continue')
    const length = await page.evaluate(() => history.length)
    await page.goBack()
    await page.waitForFunction(() => location.hash === '#page-finished')
    await checkPage('#page-finished')
    expect(await page.evaluate(() => history.length)).to.equal(length)
    expect(events.filter(event => event.includes('page-finished'))).to.deep.equal(['page-finished: onShow'])
  })

  it('restores the Finished URL after a new fragment without saving again', async () => {
    await openCloudOptions()
    await finish('#page-cloud_options-button-continue')
    const before = events.slice()
    await page.goto(origin + '/#page-welcome')
    await checkPage('#page-finished')
    expect(events).to.deep.equal(before)
  })

  async function openScanning (status) {
    // Showing Scanning with a saved filter posts settings to the Gateway.
    // Replaying this history entry after a reload would send another POST.
    await openCloudOptions({ scan_default: false, scan_filter_list: ['AA:BB:CC:DD:EE:FF'] }, status)
    await page.click('#page-cloud_options-button-continue')
    await checkPage('#page-custom_server')
    await page.click('#page-custom_server-button-check')
    await page.waitForSelector('#page-custom_server-button-continue:not(.disable-click)', { visible: true })
    await page.click('#page-custom_server-button-continue')
    await checkPage('#page-ntp_config')
    writes.push('POST /bluetooth_scanning.json')
    await page.click('#page-ntp_config-button-continue')
    await checkPage('#page-scanning')
    await page.waitForSelector('body:not(.is-loading)')
  }

  async function checkStaleTraversal (traverse) {
    await page.waitForSelector(start + ':not(.disable-click)', { visible: true })
    await checkPage('#page-welcome')
    const before = events.slice()
    await traverse()
    await checkPage('#page-welcome')
    await page.waitForResponse(origin + '/status.json')
    expect(events).to.deep.equal(before)
    expect(requests.filter(r => r === 'GET /ruuvi.json')).to.have.length(expectedLoads)
  }

  it('ignores Back to Scanning after reloading Finish', async () => {
    await openScanning()
    await finish('#page-scanning-button-continue')
    expectedLoads++
    await page.reload()
    await checkStaleTraversal(() => page.goBack())
  })

  it('ignores Forward to Scanning after a fresh LAN login', async () => {
    await openScanning(401)
    await page.goBack()
    await checkPage('#page-ntp_config')
    expectedLoads++
    await page.reload()
    await submitLogin()
    await checkStaleTraversal(() => page.goForward())
  })
})
