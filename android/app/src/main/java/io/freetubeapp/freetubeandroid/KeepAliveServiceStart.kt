package io.freetubeapp.freetubeandroid

import android.app.ForegroundServiceStartNotAllowedException
import android.os.Build

internal fun attemptKeepAliveServiceStart(
    startService: () -> Unit,
    onDenied: (Exception) -> Unit
): Boolean {
    try {
        startService()
    } catch (error: Exception) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || error !is ForegroundServiceStartNotAllowedException) {
            throw error
        }
        onDenied(error)
        return false
    }
    return true
}
