/**
 * @author TheSomeMan
 * @copyright Ruuvi Innovations Ltd, license BSD-3-Clause.
 */

import $ from 'jquery'
import WindowLocation from './window_location.mjs'

class Navigation {
  static #location
  static #currentPage = null
  static #flagSaveCfgOnPageFinished = false

  static initialize () {
    this.#location = new WindowLocation(window, hash => this.#showPage(hash))
    return this.#location
  }

  static openWizard () {
    // The wizard scrolls new sections to the top and keeps the position
    // underneath an open help popup, including during history traversal.
    window.history.scrollRestoration = 'manual'
    // Only allow history traversal after authentication and page setup.
    window.onpopstate = () => this.#location.onPopState(this.#currentPage?.id === 'page-finished')
    $('a.info-icon-button').on('click', event => {
      event.preventDefault()
      this.#location.assign(event.currentTarget.hash)
    })
    this.#location.replace('#page-welcome')
  }

  static #showPage (hash) {
    const target = document.getElementById(hash.slice(1))
    if (!target || !target.matches('section, .info-icon-overlay')) {
      return
    }
    // History API changes don't set CSS :target. Help popups belong to
    // their surrounding page, while SSL storage is a section of its own.
    $('.info-icon-overlay').removeClass('is-open')
    $(target).filter('.info-icon-overlay').addClass('is-open')
    const page = target.closest('section')
    if (page === this.#currentPage) {
      return
    }
    if (this.#currentPage) {
      $(this.#currentPage).hide().trigger('onHide')
    }
    this.#currentPage = page
    $(page).show().trigger('onShow')
    setTimeout(() => window.scrollTo(0, 0), 0)
  }

  static #change_url (url) {
    if (this.#currentPage?.id === 'page-finished') {
      return
    }
    this.#location.assign('#' + url)
  }

  static change_page_to_init_ssl_storage () {
    this.#change_url('section-init_ssl_storage')
  }

  static change_page_to_network_type () {
    this.#change_url('page-network_type')
  }

  static change_page_to_wifi_connection () {
    this.#change_url('page-wifi_connection')
  }

  static change_page_to_ethernet_connection () {
    this.#change_url('page-ethernet_connection')
  }

  static change_page_to_software_update () {
    this.#change_url('page-software_update')
  }

  static change_page_to_remote_cfg () {
    this.#change_url('page-remote_cfg')
  }

  static change_page_to_update_schedule () {
    this.#change_url('page-update_schedule')
  }

  static change_url_software_update_progress () {
    this.#change_url('page-software_update_progress')
  }

  static change_page_to_settings_lan_auth () {
    this.#change_url('page-settings_lan_auth')
  }

  static change_url_ntp_config () {
    this.#change_url('page-ntp_config')
  }

  static change_url_cloud_options () {
    this.#change_url('page-cloud_options')
  }

  static change_url_custom_server () {
    this.#change_url('page-custom_server')
  }

  static change_url_scanning () {
    this.#change_url('page-scanning')
  }

  static change_page_to_finished (num_steps, flagSaveCfgOnPageFinished = true) {
    Navigation.#flagSaveCfgOnPageFinished = flagSaveCfgOnPageFinished
    let h = ''
    h += '<ul class="progressbar">'
    for (let i = 0; i < num_steps; ++i) {
      h += '<li class="active"></li>'
    }
    h += '</ul>'
    $('section#page-finished div.progressbar-container').html(h)
    this.#change_url('page-finished')
  }

  static isRequiredToSaveCfgOnPageFinished () {
    return Navigation.#flagSaveCfgOnPageFinished
  }

}

export default Navigation
