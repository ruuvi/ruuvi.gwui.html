/**
 * @author TheSomeMan
 * @copyright Ruuvi Innovations Ltd, license BSD-3-Clause.
 */

function createWizardId () {
  const words = new Uint32Array(4)
  words[0] = Math.floor(Date.now() / 1000)
  crypto.getRandomValues(words.subarray(1))
  return words.join('-')
}

class WindowLocation {
  #window
  #showPage
  // A reload keeps browser history but creates a new set of page controllers.
  #wizardId = createWizardId()
  #currentEntry

  constructor (browserWindow, showPage) {
    this.#window = browserWindow
    this.#showPage = showPage
  }

  replace (url) {
    if (!url.startsWith('#')) {
      // Home and Ruuvi-prev-url are real document navigations.
      this.#window.location.replace(url)
      return
    }
    // Claim the initial entry even when the URL already ends in this hash.
    const entry = { wizardId: this.#wizardId, hash: url }
    this.#window.history.replaceState(entry, '', url)
    this.#display(entry)
  }

  assign (url) {
    if (!url.startsWith('#')) {
      this.#window.location.assign(url)
      return
    }
    if (this.#window.location.hash === url) {
      return
    }
    const entry = { wizardId: this.#wizardId, hash: url }
    this.#window.history.pushState(entry, '', url)
    this.#display(entry)
  }

  onPopState (locked = false) {
    const { history, location } = this.#window
    const entry = history.state
    if (entry?.wizardId !== this.#wizardId || entry.hash !== location.hash) {
      // Old steps can send requests on show. A manually entered fragment
      // also has no matching entry and may have no Forward destination.
      history.replaceState(this.#currentEntry, '', this.#currentEntry.hash)
      return
    }
    if (entry.hash === this.#currentEntry.hash) {
      return
    }
    if (locked) {
      // Back from Finish must return to the existing entry without saving again.
      history.forward()
      return
    }
    this.#display(entry)
  }

  #display (entry) {
    // History writes don't fire popstate. Remember the last displayed URL,
    // including any help popup, so an invalid navigation can be undone.
    this.#currentEntry = entry
    this.#showPage(entry.hash)
  }
}

export default WindowLocation
