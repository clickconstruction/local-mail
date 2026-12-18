// Copyright (c) 2025 TexasFortress.AI
// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

import { useToast } from "@/hooks/use-toast"
import {
  Toast,
  ToastClose,
  ToastDescription,
  ToastProvider,
  ToastTitle,
  ToastViewport,
} from "@/components/ui/toast"

export function Toaster() {
  const { toasts } = useToast()

  return (
    <ToastProvider>
      {toasts.map(function ({ id, title, description, action, size, ...props }) {
        const compact = size === "compact"
        return (
          <Toast key={id} size={size} {...props}>
            <div className={compact ? "flex min-w-0 items-baseline gap-2" : "grid gap-1"}>
              {title && (
                <ToastTitle className={compact ? "shrink-0" : undefined}>{title}</ToastTitle>
              )}
              {description && (
                <ToastDescription className={compact ? "max-w-[15rem] truncate opacity-70" : undefined}>
                  {description}
                </ToastDescription>
              )}
            </div>
            {action}
            {/* A compact notice leaves by itself, so it keeps no room for a close button. */}
            {!compact && <ToastClose />}
          </Toast>
        )
      })}
      <ToastViewport />
    </ToastProvider>
  )
}
