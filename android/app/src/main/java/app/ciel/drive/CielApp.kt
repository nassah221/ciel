package app.ciel.drive

import android.app.Application
import app.ciel.drive.core.data.FleetRepository
import app.ciel.drive.core.db.CielLocalDb
import app.ciel.drive.core.network.SessionStore
import app.ciel.drive.core.network.TraccarClient
import app.ciel.drive.core.update.UpdateRepository
import org.maplibre.android.MapLibre

class AppContainer(application: Application) {
    val sessionStore = SessionStore(application)
    val localDb = CielLocalDb(application)
    val traccarClient = TraccarClient()
    val fleetRepository = FleetRepository(sessionStore, localDb, traccarClient)
    val updateRepository = UpdateRepository(application, traccarClient.okHttpClient)
}

class CielApp : Application() {
    lateinit var container: AppContainer
        private set

    override fun onCreate() {
        super.onCreate()
        MapLibre.getInstance(this)
        container = AppContainer(this)
    }
}
