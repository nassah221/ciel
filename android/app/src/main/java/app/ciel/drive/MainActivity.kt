package app.ciel.drive

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import app.ciel.drive.core.data.AuthStage
import app.ciel.drive.core.design.Ciel
import app.ciel.drive.core.design.CielTheme
import app.ciel.drive.core.network.ThemeModePref
import app.ciel.drive.feature.auth.LoginScreen
import app.ciel.drive.feature.nav.MainShellScreen

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        val repo = (application as CielApp).container.fleetRepository

        setContent {
            val state by repo.uiState.collectAsState()
            val systemDark = isSystemInDarkTheme()
            val isDark = when (state.themeMode) {
                ThemeModePref.SYSTEM -> systemDark
                ThemeModePref.DARK -> true
                ThemeModePref.LIGHT -> false
            }

            LaunchedEffect(isDark) {
                val style = if (isDark) {
                    SystemBarStyle.dark(android.graphics.Color.TRANSPARENT)
                } else {
                    SystemBarStyle.light(
                        android.graphics.Color.TRANSPARENT,
                        android.graphics.Color.TRANSPARENT,
                    )
                }
                enableEdgeToEdge(statusBarStyle = style, navigationBarStyle = style)
            }

            CielTheme(darkTheme = isDark, reduceBlur = state.reduceBlur) {
                when (state.authStage) {
                    AuthStage.BOOTING -> {
                        Box(
                            modifier = Modifier
                                .fillMaxSize()
                                .background(Ciel.tokens.surface.page),
                            contentAlignment = Alignment.Center,
                        ) {
                            CircularProgressIndicator(color = Ciel.tokens.accent.solid)
                        }
                    }

                    AuthStage.SIGNED_OUT, AuthStage.TOTP_REQUIRED -> {
                        LoginScreen(
                            initialServerUrl = state.serverUrl,
                            requireTotp = state.authStage == AuthStage.TOTP_REQUIRED,
                            isSubmitting = state.isLoggingIn,
                            errorMessage = state.authError,
                            onLogin = repo::loginWithPassword,
                        )
                    }

                    AuthStage.AUTHENTICATED -> {
                        MainShellScreen(
                            state = state,
                            isDark = isDark,
                            onSelectDevice = { id -> repo.selectDevice(id, engageFollow = true) },
                            onSetFollowMode = repo::setFollowMode,
                            onSelectMapStyle = repo::setMapStyle,
                            onToggleAutoNightMap = { repo.setAutoNightMap(!state.autoNightMap) },
                            onToggleTheme = {
                                val next = if (isDark) ThemeModePref.LIGHT else ThemeModePref.DARK
                                repo.setThemeMode(next)
                            },
                            onToggleReduceBlur = { repo.setReduceBlur(!state.reduceBlur) },
                            onRefreshNow = repo::refreshNow,
                            onSignOut = repo::signOut,
                        )
                    }
                }
            }
        }
    }
}
