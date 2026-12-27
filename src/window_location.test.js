/**
 * @copyright Ruuvi Innovations Ltd, license BSD-3-Clause.
 */

import { expect } from 'chai'
import sinon from 'sinon'
import WindowLocation from './window_location.mjs'

describe('WindowLocation', () => {
  let browser
  let location
  let showPage

  beforeEach(() => {
    let hash = ''
    // Model a browser where any Location navigation starts a new document.
    // The History API updates the URL silently, without firing popstate.
    function navigate (url) {
      throw new Error('Unexpected document navigation to ' + url)
    }
    const setState = (state, title, url) => {
      browser.history.state = state
      hash = url
    }
    browser = {
      location: {
        get hash () { return hash },
        set hash (value) { navigate(value) },
        replace: navigate,
        assign: navigate
      },
      history: { state: null, replaceState: sinon.spy(setState), pushState: sinon.spy(setState), forward: sinon.spy() }
    }
    showPage = sinon.spy(url => expect(browser.location.hash).to.equal(url))
    location = new WindowLocation(browser, showPage)
  })

  it('replaces the entry and displays Welcome without navigating the document', () => {
    location.replace('#page-welcome')
    sinon.assert.calledOnceWithExactly(browser.history.replaceState, sinon.match.object, '', '#page-welcome')
    sinon.assert.notCalled(browser.history.pushState)
    expect(showPage.args).to.deep.equal([['#page-welcome']])
  })

  it('uses unsigned Unix seconds followed by three random words for the entire run', () => {
    const sandbox = sinon.createSandbox()
    try {
      const now = sandbox.stub(Date, 'now').returns(2200000000999)
      sandbox.stub(crypto, 'getRandomValues').callsFake(words => {
        words.set([0, 42, 0xffffffff])
        return words
      })
      const run = new WindowLocation(browser, showPage)
      run.replace('#page-welcome')
      expect(browser.history.state.wizardId).to.equal('2200000000-0-42-4294967295')

      now.returns(2200000001000)
      run.assign('#page-network_type')
      expect(browser.history.state.wizardId).to.equal('2200000000-0-42-4294967295')
    } finally {
      sandbox.restore()
    }
  })

  it('claims an existing Welcome entry on reload and rejects an earlier session', () => {
    location.replace('#page-welcome')
    const welcome = browser.history.state
    location.assign('#page-scanning')
    const scanning = browser.history.state
    browser.history.replaceState(welcome, '', '#page-welcome')

    const reloaded = new WindowLocation(browser, showPage)
    showPage.resetHistory()
    reloaded.replace('#page-welcome')
    const newWelcome = browser.history.state
    expect(newWelcome).not.to.deep.equal(welcome)
    browser.history.replaceState(scanning, '', '#page-scanning')
    reloaded.onPopState()

    expect(browser.location.hash).to.equal('#page-welcome')
    expect(browser.history.state).to.deep.equal(newWelcome)
    expect(showPage.args).to.deep.equal([['#page-welcome']])
    sinon.assert.calledOnce(browser.history.pushState)
  })

  it('pushes and displays each new destination once', () => {
    location.replace('#page-welcome')
    location.assign('#page-network_type')
    location.assign('#page-network_type')
    location.assign('#page-ethernet_connection')
    sinon.assert.calledTwice(browser.history.pushState)
    expect(showPage.args).to.deep.equal([['#page-welcome'], ['#page-network_type'], ['#page-ethernet_connection']])
  })

  it('rejects a fragment that does not match the saved entry', () => {
    location.replace('#page-welcome')
    const welcome = browser.history.state
    location.assign('#page-network_type')
    browser.history.replaceState(welcome, '', '#page-ethernet_connection')
    location.onPopState()
    expect(browser.location.hash).to.equal('#page-network_type')
    expect(showPage.args).to.deep.equal([['#page-welcome'], ['#page-network_type']])
  })

  it('only goes forward for a real Back from a locked page', () => {
    location.replace('#page-cloud_options')
    const previous = browser.history.state
    location.assign('#page-finished')
    const finished = browser.history.state
    browser.history.replaceState(null, '', '#page-welcome')
    location.onPopState(true)
    sinon.assert.notCalled(browser.history.forward)
    expect(browser.location.hash).to.equal('#page-finished')
    expect(browser.history.state).to.deep.equal(finished)

    browser.history.replaceState(previous, '', '#page-cloud_options')
    location.onPopState(true)
    sinon.assert.calledOnce(browser.history.forward)
    expect(showPage.args).to.deep.equal([['#page-cloud_options'], ['#page-finished']])
  })

  it('keeps genuine Home and previous URL redirects', () => {
    browser.location.replace = sinon.spy()
    browser.location.assign = sinon.spy()
    location.replace('/')
    location.replace('/previous-page#anchor')
    location.assign('/other-page')
    expect(browser.location.replace.args).to.deep.equal([['/'], ['/previous-page#anchor']])
    expect(browser.location.assign.args).to.deep.equal([['/other-page']])
    sinon.assert.notCalled(showPage)
    sinon.assert.notCalled(browser.history.replaceState)
    sinon.assert.notCalled(browser.history.pushState)
  })
})
