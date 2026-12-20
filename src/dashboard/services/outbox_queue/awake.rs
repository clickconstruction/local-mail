// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
use super::OutboxQueueService;

impl OutboxQueueService {
    pub async fn awake_active(&self) -> bool { self.awake.lock().await.is_some() }

    // Reconcile only after committing the queue change. Serialize the read as well
    // as the assertion so an older snapshot can never undo a newer change.
    pub async fn refresh_awake(&self) -> bool {
        if !cfg!(target_os = "macos") {
            return false;
        }
        let mut guard = self.awake.lock().await;
        let needed = sqlx::query_scalar::<_, bool>(
            "SELECT EXISTS(SELECT 1 FROM scheduled_awake a
             JOIN outbox_queue q ON q.id=a.queue_id
             WHERE q.smtp_sent=0 AND q.status IN ('scheduled','pending','sending'))",
        ).fetch_one(&self.pool).await;
        match needed {
            Ok(true) if guard.is_none() => *guard = Assertion::acquire(),
            Ok(true) => {}
            Ok(false) => *guard = None,
            Err(e) => {
                log::warn!("Could not verify scheduled sleep protection: {e}");
                *guard = None;
            }
        }
        guard.is_some()
    }

    pub async fn set_keep_awake(&self, account: &str, id: i64, enabled: bool)
        -> Result<Option<bool>, sqlx::Error>
    {
        let mut tx = self.pool.begin_with("BEGIN IMMEDIATE").await?;
        let eligible = sqlx::query_scalar::<_, bool>(
            "SELECT EXISTS(SELECT 1 FROM scheduled_mail s JOIN outbox_queue q ON q.id=s.queue_id
             WHERE q.account_email=? AND q.id=? AND q.smtp_sent=0
             AND q.status IN ('scheduled','pending','sending'))",
        ).bind(account).bind(id).fetch_one(&mut *tx).await?;
        if !eligible {
            return Ok(None);
        }
        let change = if enabled {
            "INSERT OR IGNORE INTO scheduled_awake(queue_id) VALUES (?)"
        } else {
            "DELETE FROM scheduled_awake WHERE queue_id=?"
        };
        sqlx::query(change).bind(id).execute(&mut *tx).await?;
        tx.commit().await?;
        let active = self.refresh_awake().await;
        Ok(Some(enabled && active))
    }
}

#[cfg(not(target_os = "macos"))]
pub(super) struct Assertion;
#[cfg(not(target_os = "macos"))]
impl Assertion {
    fn acquire() -> Option<Self> { None }
}

#[cfg(target_os = "macos")]
pub(super) use mac::Assertion;

#[cfg(target_os = "macos")]
mod mac {
    use std::ffi::{c_char, c_void};
    use std::ptr::null;

    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        fn CFStringCreateWithCString(alloc: *const c_void, text: *const c_char, encoding: u32) -> *const c_void;
        fn CFRelease(object: *const c_void);
    }
    #[link(name = "IOKit", kind = "framework")]
    extern "C" {
        fn IOPMAssertionCreateWithName(kind: *const c_void, level: u32, name: *const c_void, id: *mut u32) -> i32;
        fn IOPMAssertionRelease(id: u32) -> i32;
    }

    // One process-bound assertion, never a display assertion or a power-setting change.
    pub(crate) struct Assertion(u32);
    impl Assertion {
        pub(super) fn acquire() -> Option<Self> {
            const UTF8: u32 = 0x08000100;
            const LEVEL_ON: u32 = 255;
            let mut id = 0;
            // SAFETY: both strings are static NUL-terminated literals. Release each
            // owned, non-null CFString after the synchronous IOKit call.
            let result = unsafe {
                let kind = CFStringCreateWithCString(null(), c"PreventUserIdleSystemSleep".as_ptr(), UTF8);
                if kind.is_null() { return None; }
                let name = CFStringCreateWithCString(null(), c"Local Mail - Send Later".as_ptr(), UTF8);
                if name.is_null() {
                    CFRelease(kind);
                    return None;
                }
                let result = IOPMAssertionCreateWithName(kind, LEVEL_ON, name, &mut id);
                CFRelease(name);
                CFRelease(kind);
                result
            };
            if result != 0 {
                log::warn!("macOS declined the Send Later sleep assertion: {result}");
                return None;
            }
            Some(Self(id))
        }
    }
    impl Drop for Assertion {
        fn drop(&mut self) {
            // SAFETY: only a successful create yields this unique, non-cloneable handle.
            let result = unsafe { IOPMAssertionRelease(self.0) };
            if result != 0 {
                log::warn!("Could not release the Send Later sleep assertion: {result}");
            }
        }
    }
}
