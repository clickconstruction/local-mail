// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

//! Account sync, the parts that touch nothing: the recovery key, sealing and
//! opening the bundle, and the rules that bring two sides into step.

use super::vault_stand_in::{google_account, password_account};
use chrono::{Duration, Utc};
use rustymail::dashboard::services::account_store::StoredAccount;
use rustymail::dashboard::services::vault::bundle::{Bundle, BUNDLE_FORMAT};
use rustymail::dashboard::services::vault::key;
use rustymail::dashboard::services::vault::merge::{
    plan, Here, KnownAccounts, Plan, TOKEN_REFRESH_DAYS,
};
use rustymail::dashboard::services::vault::registrations::{Registration, Registrations};
use rustymail::dashboard::services::vault::VaultError;

const ADDRESS: &str = "dana@example.test";

/// Plans a sync for a computer with these accounts and this memory of the last one.
fn planned(
    accounts: &[StoredAccount],
    known: &KnownAccounts,
    vault: Option<&Bundle>,
    send_sign_ins: bool,
) -> Plan {
    let here = Here {
        accounts,
        known,
        default_account: accounts.first().map(|a| a.email_address.as_str()),
        registrations: &Registrations::default(),
        computer: "test computer",
        send_sign_ins,
    };
    plan(&here, vault, Utc::now())
}

#[test]
fn a_recovery_key_is_the_vault_key_in_groups_and_reads_back_however_it_is_typed() {
    let vault_key = key::generate();
    assert_eq!(vault_key.len(), 64);
    assert_ne!(vault_key, key::generate());

    let recovery = key::recovery_key(&vault_key);
    assert_eq!(recovery.split('-').count(), 16);
    assert!(recovery.split('-').all(|group| group.len() == 4));
    assert_eq!(key::from_recovery_key(&recovery), Some(vault_key.clone()));
    let typed_loosely = format!("  {}\n", recovery.to_lowercase().replace('-', " "));
    assert_eq!(key::from_recovery_key(&typed_loosely), Some(vault_key));

    assert_eq!(
        key::from_recovery_key(&recovery[..recovery.len() - 1]),
        None
    );
    assert_eq!(key::from_recovery_key(&recovery.replace('-', "/")), None);
    assert_eq!(key::from_recovery_key(&"G".repeat(64)), None);
}

#[test]
fn a_sealed_bundle_opens_only_with_its_key_and_only_unchanged() {
    let vault_key = key::generate();
    let made = planned(
        &[password_account(ADDRESS, "app-password")],
        &KnownAccounts::new(),
        None,
        false,
    );
    let sealed = made.bundle.seal(&vault_key).unwrap();

    assert!(sealed.starts_with("ENC:v1:"));
    assert!(!sealed.contains("app-password") && !sealed.contains(ADDRESS));
    let opened = Bundle::open(&sealed, &vault_key).unwrap();
    assert_eq!(opened.accounts[0].account.imap.password, "app-password");
    assert!(opened.holds_the_same_as(&made.bundle));

    assert!(matches!(
        Bundle::open(&sealed, &key::generate()),
        Err(VaultError::WrongKey)
    ));
    let mut changed = sealed.clone();
    let last = changed.pop().unwrap();
    changed.push(if last == 'A' { 'B' } else { 'A' });
    assert!(Bundle::open(&changed, &vault_key).is_err());
    assert!(matches!(
        Bundle::open("just some text", &vault_key),
        Err(VaultError::NotABundle)
    ));

    let mut newer = made.bundle.clone();
    newer.format = BUNDLE_FORMAT + 1;
    assert!(matches!(
        Bundle::open(&newer.seal(&vault_key).unwrap(), &vault_key),
        Err(VaultError::NewerFormat)
    ));
}

#[test]
fn a_new_computer_takes_every_account_and_the_first_computers_default() {
    let first = [
        google_account(ADDRESS, "refresh-1"),
        password_account("work@example.test", "pw"),
    ];
    let vault = planned(&first, &KnownAccounts::new(), None, false).bundle;

    let on_new = planned(&[], &KnownAccounts::new(), Some(&vault), false);

    assert_eq!(on_new.add.len(), 2);
    assert_eq!(on_new.default_here.as_deref(), Some(ADDRESS));
    assert!(
        !on_new.upload,
        "taking accounts changes nothing in the vault"
    );
    assert_eq!(on_new.known.len(), 2);
}

#[test]
fn a_refreshed_token_is_not_a_change_until_the_vaults_copy_is_old() {
    let before = google_account(ADDRESS, "refresh-1");
    let first = planned(
        std::slice::from_ref(&before),
        &KnownAccounts::new(),
        None,
        false,
    );
    let mut refreshed = before.clone();
    refreshed.oauth_refresh_token = Some("refresh-2".to_string());
    refreshed.updated_at = Utc::now() + Duration::minutes(5);

    let soon = planned(
        &[refreshed.clone()],
        &first.known,
        Some(&first.bundle),
        false,
    );
    assert!(!soon.upload && soon.update.is_empty());

    let asked = planned(
        &[refreshed.clone()],
        &first.known,
        Some(&first.bundle),
        true,
    );
    assert!(asked.upload);
    assert_eq!(
        asked.bundle.accounts[0]
            .account
            .oauth_refresh_token
            .as_deref(),
        Some("refresh-2")
    );

    let mut old_vault = first.bundle.clone();
    old_vault.accounts[0].token_at = Utc::now() - Duration::days(TOKEN_REFRESH_DAYS + 1);
    let later = planned(&[refreshed], &first.known, Some(&old_vault), false);
    assert!(later.upload);
    assert_eq!(
        later.bundle.accounts[0]
            .account
            .oauth_refresh_token
            .as_deref(),
        Some("refresh-2")
    );
}

#[test]
fn the_settings_changed_last_win_and_each_computer_keeps_its_own_sign_in() {
    let original = google_account(ADDRESS, "refresh-1");
    let first = planned(
        std::slice::from_ref(&original),
        &KnownAccounts::new(),
        None,
        false,
    );

    // Changed here after the last sync: the vault takes it.
    let mut renamed_here = original.clone();
    renamed_here.display_name = "Renamed here".to_string();
    renamed_here.updated_at = Utc::now() + Duration::minutes(1);
    let up = planned(
        &[renamed_here.clone()],
        &first.known,
        Some(&first.bundle),
        false,
    );
    assert!(up.upload && up.update.is_empty());
    assert_eq!(up.bundle.accounts[0].account.display_name, "Renamed here");

    // Another computer, unchanged since the first sync, with its own refreshed
    // token: it takes the new name and keeps the token it has.
    let mut other = original.clone();
    other.oauth_refresh_token = Some("refresh-of-other".to_string());
    let down = planned(&[other], &first.known, Some(&up.bundle), false);
    assert!(!down.upload);
    assert_eq!(down.update.len(), 1);
    assert_eq!(down.update[0].display_name, "Renamed here");
    assert_eq!(
        down.update[0].oauth_refresh_token.as_deref(),
        Some("refresh-of-other")
    );
}

#[test]
fn an_account_removed_here_stays_in_the_vault_and_is_not_taken_again() {
    let both = [
        google_account(ADDRESS, "refresh-1"),
        password_account("work@example.test", "pw"),
    ];
    let first = planned(&both, &KnownAccounts::new(), None, false);

    let after_removal = planned(&both[1..], &first.known, Some(&first.bundle), false);

    assert!(after_removal.add.is_empty() && after_removal.remove.is_empty());
    assert!(!after_removal.upload);
    assert_eq!(after_removal.bundle.accounts.len(), 2);
    // And the time after that.
    let again = planned(&both[1..], &after_removal.known, Some(&first.bundle), false);
    assert!(again.add.is_empty());
}

#[test]
fn an_account_removed_everywhere_goes_unless_it_was_changed_since() {
    let account = google_account(ADDRESS, "refresh-1");
    let first = planned(
        std::slice::from_ref(&account),
        &KnownAccounts::new(),
        None,
        false,
    );
    let mut vault = first.bundle.clone();
    vault.accounts.clear();
    vault
        .removed
        .push(rustymail::dashboard::services::vault::bundle::Tombstone {
            email_address: ADDRESS.to_string(),
            removed_at: Utc::now() + Duration::minutes(1),
        });

    let gone = planned(
        std::slice::from_ref(&account),
        &first.known,
        Some(&vault),
        false,
    );
    assert_eq!(gone.remove, vec![ADDRESS.to_string()]);
    assert!(gone.bundle.accounts.is_empty() && gone.bundle.removed.len() == 1);

    // Set up again after it was removed: it is an account again, everywhere.
    let mut set_up_again = account;
    set_up_again.display_name = "Back".to_string();
    set_up_again.updated_at = Utc::now() + Duration::minutes(2);
    let back = planned(&[set_up_again], &first.known, Some(&vault), false);
    assert!(back.remove.is_empty() && back.upload);
    assert_eq!(back.bundle.accounts.len(), 1);
    assert!(back.bundle.removed.is_empty());
}

#[test]
fn registrations_fill_in_what_a_computer_lacks_and_never_replace_its_own() {
    let google = Registration {
        client_id: "google-client".to_string(),
        client_secret: Some("google-secret".to_string()),
        tenant_id: None,
    };
    let own_microsoft = Registration {
        client_id: "own-microsoft".to_string(),
        ..Registration::default()
    };
    let vault = Registrations {
        google: Some(google.clone()),
        microsoft: Some(Registration {
            client_id: "vault-microsoft".to_string(),
            ..Registration::default()
        }),
    };
    let here = Registrations {
        google: None,
        microsoft: Some(own_microsoft.clone()),
    };

    let missing = vault.missing_from(&here);
    assert_eq!(missing.google, Some(google.clone()));
    assert_eq!(missing.microsoft, None);
    let kept = here.or(&vault);
    assert_eq!(kept.google, Some(google));
    assert_eq!(kept.microsoft, Some(own_microsoft));
    assert!(Registrations::default().is_empty() && !kept.is_empty());
}
