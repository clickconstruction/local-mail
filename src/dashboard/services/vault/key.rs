// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

//! The vault key: 32 random bytes that open the account bundle. A person carries
//! it to their next computer as a recovery key, the same bytes written in groups.

use rand::RngCore;

/// AES-256 takes a key of this many bytes.
const KEY_BYTES: usize = 32;
/// A recovery key is written in groups of this many characters.
const GROUP_LENGTH: usize = 4;
const GROUP_SEPARATOR: char = '-';

/// A new vault key, as the hex the encryption code takes.
pub fn generate() -> String {
    let mut bytes = [0u8; KEY_BYTES];
    rand::rngs::OsRng.fill_bytes(&mut bytes);
    hex::encode(bytes)
}

/// The key as a person reads and types it: capitals in groups of four.
pub fn recovery_key(key_hex: &str) -> String {
    let capitals: Vec<char> = key_hex.to_uppercase().chars().collect();
    capitals
        .chunks(GROUP_LENGTH)
        .map(|group| group.iter().collect::<String>())
        .collect::<Vec<_>>()
        .join(&GROUP_SEPARATOR.to_string())
}

/// The key a person typed, or none when it is not a whole recovery key. Spaces,
/// line breaks and the separator are ignored, as is the case of the letters.
pub fn from_recovery_key(typed: &str) -> Option<String> {
    let is_filler = |c: char| c == GROUP_SEPARATOR || c.is_whitespace();
    if typed
        .chars()
        .any(|c| !c.is_ascii_hexdigit() && !is_filler(c))
    {
        return None;
    }
    let key: String = typed
        .chars()
        .filter(|c| c.is_ascii_hexdigit())
        .map(|c| c.to_ascii_lowercase())
        .collect();
    (key.len() == KEY_BYTES * 2).then_some(key)
}
