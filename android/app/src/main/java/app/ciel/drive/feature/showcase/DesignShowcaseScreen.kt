package app.ciel.drive.feature.showcase

import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.DarkMode
import androidx.compose.material.icons.rounded.LightMode
import androidx.compose.material.icons.rounded.Security
import androidx.compose.material.icons.rounded.SystemUpdate
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.ciel.drive.BuildConfig
import app.ciel.drive.core.design.Ciel
import app.ciel.drive.core.design.CielCarvedSegmentedDeck
import app.ciel.drive.core.design.CielDeckCard
import app.ciel.drive.core.design.CielInstrumentWell
import app.ciel.drive.core.design.CielPrimaryButton
import app.ciel.drive.core.design.CielRadii
import app.ciel.drive.core.design.CielStatePill
import app.ciel.drive.core.design.CielTheme
import app.ciel.drive.core.design.CielTonalChip
import app.ciel.drive.core.design.CielVehicleCutout
import app.ciel.drive.core.design.GeistFontFamily
import app.ciel.drive.core.design.tabularNums
import app.ciel.drive.core.domain.VehicleCatalog

enum class HeroTelemetryState(val label: String) {
    PARKED("Parked"),
    ACC_BRAKE("ACC Idle"),
    MOVING("Moving"),
    PARK_WATCH("Park Watch"),
}

enum class GarageDeckTab {
    SECURITY,
    FUEL,
    RELAY,
}

@Composable
fun DesignShowcaseScreen(
    isDark: Boolean,
    onToggleTheme: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val tok = Ciel.tokens
    var selectedPreset by remember { mutableStateOf(VehicleCatalog.presets.first()) }
    var heroState by remember { mutableStateOf(HeroTelemetryState.PARKED) }
    var deckTab by remember { mutableStateOf(GarageDeckTab.SECURITY) }

    val ambientRimColor: Color? = when (heroState) {
        HeroTelemetryState.PARKED -> null
        HeroTelemetryState.ACC_BRAKE -> tok.crimson.solid
        HeroTelemetryState.MOVING -> tok.emerald.solid
        HeroTelemetryState.PARK_WATCH -> tok.amber.solid
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(tok.surface.page)
            .systemBarsPadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 14.dp, vertical = 14.dp)
            .padding(bottom = 84.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        // Header bar
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Column {
                Text(
                    text = "Ciel",
                    style = MaterialTheme.typography.headlineSmall,
                    color = tok.text.primary,
                )
                Text(
                    text = "Horizon Deck · Ciel Twilight",
                    style = MaterialTheme.typography.bodySmall,
                    color = tok.text.secondary,
                )
            }
            IconButton(onClick = onToggleTheme) {
                Icon(
                    imageVector = if (isDark) Icons.Rounded.LightMode else Icons.Rounded.DarkMode,
                    contentDescription = "Toggle theme",
                    tint = tok.accent.text,
                )
            }
        }

        // Preset switcher chips (10 auto-synced cutouts)
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            VehicleCatalog.presets.forEach { preset ->
                CielTonalChip(
                    label = preset.shortLabel,
                    selected = preset.id == selectedPreset.id,
                    onClick = { selectedPreset = preset },
                )
            }
        }

        // Clean Studio Vehicle Cutout Showcase Card
        CielDeckCard(
            cornerRadius = CielRadii.HeroCard,
            ambientRimColor = ambientRimColor,
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = selectedPreset.model,
                        style = MaterialTheme.typography.titleMedium,
                        color = tok.text.primary,
                    )
                    Text(
                        text = when (heroState) {
                            HeroTelemetryState.PARKED -> "Parked · 7h 52m"
                            HeroTelemetryState.ACC_BRAKE -> "ACC On · Brake Hold · 12:00:12 AM"
                            HeroTelemetryState.MOVING -> "Driving · 62 km/h · 12:00:12 AM"
                            HeroTelemetryState.PARK_WATCH -> "Park Watch Armed · 100 m"
                        },
                        style = MaterialTheme.typography.bodySmall.tabularNums(),
                        color = tok.text.secondary,
                    )
                }
                val tone = when (heroState) {
                    HeroTelemetryState.PARKED -> tok.accent
                    HeroTelemetryState.ACC_BRAKE -> tok.crimson
                    HeroTelemetryState.MOVING -> tok.emerald
                    HeroTelemetryState.PARK_WATCH -> tok.amber
                }
                CielStatePill(label = heroState.label, tone = tone)
            }

            Spacer(Modifier.height(10.dp))

            CielVehicleCutout(
                preset = selectedPreset,
                contentDescription = selectedPreset.subtitle,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(152.dp),
            )

            Spacer(Modifier.height(10.dp))

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                HeroTelemetryState.entries.forEach { entry ->
                    CielTonalChip(
                        label = entry.label,
                        selected = heroState == entry,
                        onClick = { heroState = entry },
                    )
                }
            }

            Spacer(Modifier.height(10.dp))

            CielInstrumentWell {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    TelemetryCell("Ignition", if (heroState == HeroTelemetryState.PARKED) "OFF" else "ACC ON")
                    TelemetryCell("Battery", "12.8 V")
                    TelemetryCell("Today", "108 km")
                    TelemetryCell("Updated", "12:00:12 AM")
                }
            }

            Spacer(Modifier.height(12.dp))

            CielPrimaryButton(
                label = "Navigate to Vehicle",
                onClick = {},
                modifier = Modifier.fillMaxWidth(),
            )
        }

        // Carved Segmented Deck demo
        CielDeckCard {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Icon(
                    imageVector = Icons.Rounded.Security,
                    contentDescription = null,
                    tint = tok.accent.text,
                    modifier = Modifier.size(17.dp),
                )
                Text(
                    text = "Garage Deck",
                    style = MaterialTheme.typography.titleSmall,
                    color = tok.text.primary,
                )
            }
            Spacer(Modifier.height(10.dp))
            CielCarvedSegmentedDeck(
                options = listOf(
                    GarageDeckTab.SECURITY to "Security",
                    GarageDeckTab.FUEL to "Fuel",
                    GarageDeckTab.RELAY to "Relay",
                ),
                selected = deckTab,
                onSelect = { deckTab = it },
            )
            Spacer(Modifier.height(10.dp))
            HorizontalDivider(color = tok.surface.hairline)
            Spacer(Modifier.height(8.dp))
            Text(
                text = when (deckTab) {
                    GarageDeckTab.SECURITY -> "1-tap Park Watch rings arm exit alerts without false arrival noise."
                    GarageDeckTab.FUEL -> "Auto-detected pump stops sync directly via device attributes."
                    GarageDeckTab.RELAY -> "Biometric confirmation protects engine cutoff and reset actions."
                },
                style = MaterialTheme.typography.bodySmall,
                color = tok.text.secondary,
            )
        }

        // OTA & Architecture Status Card
        CielDeckCard {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.SystemUpdate,
                        contentDescription = null,
                        tint = tok.accent.text,
                        modifier = Modifier.size(17.dp),
                    )
                    Text(
                        text = "Direct OTA Channel",
                        style = MaterialTheme.typography.titleSmall,
                        color = tok.text.primary,
                    )
                }
                CielStatePill(label = "v${BuildConfig.VERSION_NAME}", tone = tok.emerald)
            }
            Spacer(Modifier.height(8.dp))
            Text(
                text = "Signed releases verify SHA-256 against ${BuildConfig.UPDATE_MANIFEST_PATH} with zero Play Store dependency.",
                style = MaterialTheme.typography.bodySmall,
                color = tok.text.secondary,
            )
        }
    }
}

@Composable
private fun TelemetryCell(label: String, value: String) {
    val tok = Ciel.tokens
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(
            text = label,
            fontFamily = GeistFontFamily,
            fontWeight = FontWeight.SemiBold,
            fontSize = 11.sp,
            color = tok.text.secondary,
        )
        Text(
            text = value,
            style = MaterialTheme.typography.bodySmall.tabularNums(),
            fontWeight = FontWeight.Bold,
            color = tok.text.primary,
        )
    }
}

@Preview(name = "Ciel Showcase — Dark", showBackground = true)
@Composable
private fun DesignShowcaseDarkPreview() {
    CielTheme(darkTheme = true) {
        DesignShowcaseScreen(isDark = true, onToggleTheme = {})
    }
}

@Preview(name = "Ciel Showcase — Light", showBackground = true)
@Composable
private fun DesignShowcaseLightPreview() {
    CielTheme(darkTheme = false) {
        DesignShowcaseScreen(isDark = false, onToggleTheme = {})
    }
}
