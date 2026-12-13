package app.ciel.drive.feature.auth

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Navigation
import androidx.compose.material.icons.rounded.Visibility
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.autofill.ContentType
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.contentType
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.ciel.drive.core.design.Ciel
import app.ciel.drive.core.design.CielDeckCard
import app.ciel.drive.core.design.CielPrimaryButton
import app.ciel.drive.core.design.CielRadii
import app.ciel.drive.core.design.CielStatePill
import app.ciel.drive.core.design.GeistFontFamily

@Composable
fun LoginScreen(
    initialServerUrl: String,
    requireTotp: Boolean,
    isSubmitting: Boolean,
    errorMessage: String?,
    onLogin: (serverUrl: String, email: String, password: String, totpCode: String?) -> Unit,
    modifier: Modifier = Modifier,
) {
    val tok = Ciel.tokens
    var serverUrl by rememberSaveable(initialServerUrl) { mutableStateOf(initialServerUrl) }
    var email by rememberSaveable { mutableStateOf("") }
    var password by rememberSaveable { mutableStateOf("") }
    var totpCode by rememberSaveable { mutableStateOf("") }
    var showPassword by rememberSaveable { mutableStateOf(false) }

    val fieldColors = OutlinedTextFieldDefaults.colors(
        focusedContainerColor = tok.surface.inputFocus,
        unfocusedContainerColor = tok.surface.input,
        focusedBorderColor = tok.accent.solid,
        unfocusedBorderColor = tok.surface.hairline,
        focusedLabelColor = tok.accent.text,
        unfocusedLabelColor = tok.text.secondary,
        focusedTextColor = tok.text.primary,
        unfocusedTextColor = tok.text.primary,
        cursorColor = tok.accent.solid,
    )

    val canSubmit = serverUrl.isNotBlank() &&
        email.isNotBlank() &&
        password.isNotBlank() &&
        (!requireTotp || totpCode.isNotBlank()) &&
        !isSubmitting

    fun submit() {
        if (canSubmit) {
            onLogin(serverUrl, email, password, totpCode.takeIf { requireTotp && it.isNotBlank() })
        }
    }

    Box(
        modifier = modifier
            .fillMaxSize()
            .background(tok.surface.page)
            .systemBarsPadding()
            .imePadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 18.dp, vertical = 24.dp),
        contentAlignment = Alignment.Center,
    ) {
        CielDeckCard(
            ambientRimColor = if (errorMessage != null) tok.crimson.solid else tok.accent.solid.copy(alpha = 0.35f),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Box(
                    modifier = Modifier
                        .size(44.dp)
                        .clip(RoundedCornerShape(CielRadii.Control))
                        .background(tok.accent.soft),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Navigation,
                        contentDescription = null,
                        tint = tok.accent.solid,
                        modifier = Modifier.size(22.dp),
                    )
                }
                Column {
                    Text(
                        text = "Ciel",
                        style = MaterialTheme.typography.headlineSmall,
                        color = tok.text.primary,
                    )
                    Text(
                        text = "Sign in to your fleet server",
                        style = MaterialTheme.typography.bodySmall,
                        color = tok.text.secondary,
                    )
                }
            }

            Spacer(Modifier.height(18.dp))

            OutlinedTextField(
                value = serverUrl,
                onValueChange = { serverUrl = it },
                label = { Text("Server URL", fontFamily = GeistFontFamily) },
                placeholder = { Text("https://fleet.example.com", fontFamily = GeistFontFamily) },
                singleLine = true,
                shape = RoundedCornerShape(CielRadii.Control),
                colors = fieldColors,
                keyboardOptions = KeyboardOptions(
                    keyboardType = KeyboardType.Uri,
                    imeAction = ImeAction.Next,
                ),
                modifier = Modifier.fillMaxWidth(),
            )

            Spacer(Modifier.height(12.dp))

            OutlinedTextField(
                value = email,
                onValueChange = { email = it },
                label = { Text("Email", fontFamily = GeistFontFamily) },
                singleLine = true,
                shape = RoundedCornerShape(CielRadii.Control),
                colors = fieldColors,
                keyboardOptions = KeyboardOptions(
                    keyboardType = KeyboardType.Email,
                    imeAction = ImeAction.Next,
                ),
                modifier = Modifier
                    .fillMaxWidth()
                    .semantics { contentType = ContentType.EmailAddress },
            )

            Spacer(Modifier.height(12.dp))

            OutlinedTextField(
                value = password,
                onValueChange = { password = it },
                label = { Text("Password", fontFamily = GeistFontFamily) },
                singleLine = true,
                shape = RoundedCornerShape(CielRadii.Control),
                colors = fieldColors,
                visualTransformation = if (showPassword) VisualTransformation.None else PasswordVisualTransformation(),
                trailingIcon = {
                    IconButton(onClick = { showPassword = !showPassword }) {
                        Icon(
                            imageVector = if (showPassword) Icons.Rounded.VisibilityOff else Icons.Rounded.Visibility,
                            contentDescription = if (showPassword) "Hide password" else "Show password",
                            tint = tok.text.secondary,
                        )
                    }
                },
                keyboardOptions = KeyboardOptions(
                    keyboardType = KeyboardType.Password,
                    imeAction = if (requireTotp) ImeAction.Next else ImeAction.Done,
                ),
                keyboardActions = KeyboardActions(onDone = { submit() }),
                modifier = Modifier
                    .fillMaxWidth()
                    .semantics { contentType = ContentType.Password },
            )

            if (requireTotp) {
                Spacer(Modifier.height(12.dp))
                OutlinedTextField(
                    value = totpCode,
                    onValueChange = { totpCode = it },
                    label = { Text("2FA Code", fontFamily = GeistFontFamily) },
                    singleLine = true,
                    shape = RoundedCornerShape(CielRadii.Control),
                    colors = fieldColors,
                    keyboardOptions = KeyboardOptions(
                        keyboardType = KeyboardType.Number,
                        imeAction = ImeAction.Done,
                    ),
                    keyboardActions = KeyboardActions(onDone = { submit() }),
                    modifier = Modifier.fillMaxWidth(),
                )
            }

            if (!errorMessage.isNullOrBlank()) {
                Spacer(Modifier.height(12.dp))
                CielStatePill(label = errorMessage, tone = tok.crimson)
            }

            Spacer(Modifier.height(16.dp))

            if (isSubmitting) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(46.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    CircularProgressIndicator(
                        color = tok.accent.solid,
                        strokeWidth = 2.5.dp,
                        modifier = Modifier.size(24.dp),
                    )
                }
            } else {
                CielPrimaryButton(
                    label = "Sign In",
                    onClick = ::submit,
                    enabled = canSubmit,
                    modifier = Modifier.fillMaxWidth(),
                )
            }

            Spacer(Modifier.height(10.dp))
            Text(
                text = "Credentials stay encrypted on this device via Android Keystore.",
                fontFamily = GeistFontFamily,
                fontSize = 11.sp,
                fontWeight = FontWeight.Medium,
                color = tok.text.tertiary,
            )
        }
    }
}
