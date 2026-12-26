package io.freetubeapp.freetubeandroid

import android.app.ForegroundServiceStartNotAllowedException
import android.os.Build
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class KeepAliveServiceStartTest {
    @Test
    fun returnsTrueWhenServiceStarts() {
        var called = false

        val started = attemptKeepAliveServiceStart(
            startService = { called = true },
            onDenied = { throw AssertionError("Unexpected denial", it) }
        )

        assertTrue(started)
        assertTrue(called)
    }

    @Test
    fun handlesForegroundServiceStartDenial() {
        assumeTrue(Build.VERSION.SDK_INT >= Build.VERSION_CODES.S)
        val denied = ForegroundServiceStartNotAllowedException("start denied")
        var reported: Exception? = null

        val started = attemptKeepAliveServiceStart(
            startService = { throw denied },
            onDenied = { reported = it }
        )

        assertFalse(started)
        assertSame(denied, reported)
    }

    @Test
    fun rethrowsUnexpectedExceptions() {
        val failure = IllegalStateException("unexpected failure")

        val thrown = assertThrows(IllegalStateException::class.java) {
            attemptKeepAliveServiceStart(
                startService = { throw failure },
                onDenied = { throw AssertionError("Unexpected denial", it) }
            )
        }

        assertSame(failure, thrown)
    }
}
