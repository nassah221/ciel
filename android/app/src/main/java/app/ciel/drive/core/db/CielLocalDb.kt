package app.ciel.drive.core.db

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import app.ciel.drive.core.network.TraccarDevice
import app.ciel.drive.core.network.TraccarEvent
import app.ciel.drive.core.network.TraccarGeofence
import app.ciel.drive.core.network.TraccarJson
import app.ciel.drive.core.network.TraccarPosition
import kotlinx.serialization.builtins.ListSerializer

/**
 * Lightweight SQLite offline-first cache (`<300ms` cold launch hydration without KSP codegen).
 */
class CielLocalDb(context: Context) : SQLiteOpenHelper(context, DB_NAME, null, DB_VERSION) {
    override fun onConfigure(db: SQLiteDatabase) {
        super.onConfigure(db)
        db.enableWriteAheadLogging()
    }

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL("CREATE TABLE IF NOT EXISTS devices (id INTEGER PRIMARY KEY, json TEXT NOT NULL)")
        db.execSQL("CREATE TABLE IF NOT EXISTS positions (device_id INTEGER PRIMARY KEY, json TEXT NOT NULL)")
        db.execSQL("CREATE TABLE IF NOT EXISTS geofences (id INTEGER PRIMARY KEY, json TEXT NOT NULL)")
        db.execSQL(
            "CREATE TABLE IF NOT EXISTS events (" +
                "id INTEGER PRIMARY KEY, " +
                "device_id INTEGER NOT NULL, " +
                "event_time TEXT, " +
                "json TEXT NOT NULL)",
        )
        db.execSQL(
            "CREATE TABLE IF NOT EXISTS kv_cache (" +
                "cache_key TEXT PRIMARY KEY, " +
                "updated_at INTEGER NOT NULL, " +
                "json TEXT NOT NULL)",
        )
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) = Unit

    fun readDevices(): List<TraccarDevice> = readJsonRows("devices") { raw ->
        TraccarJson.decodeFromString(TraccarDevice.serializer(), raw)
    }

    fun replaceDevices(items: List<TraccarDevice>) {
        val db = writableDatabase
        db.beginTransaction()
        try {
            db.delete("devices", null, null)
            items.forEach { d ->
                val cv = ContentValues(2).apply {
                    put("id", d.id)
                    put("json", TraccarJson.encodeToString(TraccarDevice.serializer(), d))
                }
                db.insertWithOnConflict("devices", null, cv, SQLiteDatabase.CONFLICT_REPLACE)
            }
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    fun upsertDevices(items: List<TraccarDevice>) {
        if (items.isEmpty()) return
        val db = writableDatabase
        db.beginTransaction()
        try {
            items.forEach { d ->
                val cv = ContentValues(2).apply {
                    put("id", d.id)
                    put("json", TraccarJson.encodeToString(TraccarDevice.serializer(), d))
                }
                db.insertWithOnConflict("devices", null, cv, SQLiteDatabase.CONFLICT_REPLACE)
            }
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    fun readPositions(): List<TraccarPosition> = readJsonRows("positions") { raw ->
        TraccarJson.decodeFromString(TraccarPosition.serializer(), raw)
    }

    fun upsertPositions(items: List<TraccarPosition>) {
        if (items.isEmpty()) return
        val db = writableDatabase
        db.beginTransaction()
        try {
            items.forEach { p ->
                val cv = ContentValues(2).apply {
                    put("device_id", p.deviceId)
                    put("json", TraccarJson.encodeToString(TraccarPosition.serializer(), p))
                }
                db.insertWithOnConflict("positions", null, cv, SQLiteDatabase.CONFLICT_REPLACE)
            }
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    fun readGeofences(): List<TraccarGeofence> = readJsonRows("geofences") { raw ->
        TraccarJson.decodeFromString(TraccarGeofence.serializer(), raw)
    }

    fun replaceGeofences(items: List<TraccarGeofence>) {
        val db = writableDatabase
        db.beginTransaction()
        try {
            db.delete("geofences", null, null)
            items.forEach { g ->
                val cv = ContentValues(2).apply {
                    put("id", g.id)
                    put("json", TraccarJson.encodeToString(TraccarGeofence.serializer(), g))
                }
                db.insertWithOnConflict("geofences", null, cv, SQLiteDatabase.CONFLICT_REPLACE)
            }
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    fun readEvents(limit: Int = MAX_EVENTS): List<TraccarEvent> {
        val list = mutableListOf<TraccarEvent>()
        readableDatabase.rawQuery(
            "SELECT json FROM events ORDER BY event_time DESC, id DESC LIMIT ?",
            arrayOf(limit.toString()),
        ).use { cursor ->
            while (cursor.moveToNext()) {
                runCatching {
                    TraccarJson.decodeFromString(TraccarEvent.serializer(), cursor.getString(0))
                }.getOrNull()?.let(list::add)
            }
        }
        return list
    }

    fun upsertEvents(items: List<TraccarEvent>) {
        if (items.isEmpty()) return
        val db = writableDatabase
        db.beginTransaction()
        try {
            items.forEach { ev ->
                if (ev.id > 0L) {
                    val cv = ContentValues(4).apply {
                        put("id", ev.id)
                        put("device_id", ev.deviceId)
                        put("event_time", ev.eventTime ?: "")
                        put("json", TraccarJson.encodeToString(TraccarEvent.serializer(), ev))
                    }
                    db.insertWithOnConflict("events", null, cv, SQLiteDatabase.CONFLICT_REPLACE)
                }
            }
            db.execSQL(
                "DELETE FROM events WHERE id NOT IN (SELECT id FROM events ORDER BY event_time DESC, id DESC LIMIT $MAX_EVENTS)",
            )
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    fun <T> writeKvList(
        key: String,
        items: List<T>,
        serializer: kotlinx.serialization.KSerializer<List<T>>,
    ) {
        val cv = ContentValues(3).apply {
            put("cache_key", key)
            put("updated_at", System.currentTimeMillis())
            put("json", TraccarJson.encodeToString(serializer, items))
        }
        writableDatabase.insertWithOnConflict("kv_cache", null, cv, SQLiteDatabase.CONFLICT_REPLACE)
    }

    fun <T> readKvList(
        key: String,
        serializer: kotlinx.serialization.KSerializer<List<T>>,
    ): List<T> {
        readableDatabase.rawQuery(
            "SELECT json FROM kv_cache WHERE cache_key = ?",
            arrayOf(key),
        ).use { cursor ->
            if (cursor.moveToFirst()) {
                return runCatching {
                    TraccarJson.decodeFromString(serializer, cursor.getString(0))
                }.getOrDefault(emptyList())
            }
        }
        return emptyList()
    }

    fun clearAll() {
        val db = writableDatabase
        db.beginTransaction()
        try {
            db.delete("devices", null, null)
            db.delete("positions", null, null)
            db.delete("geofences", null, null)
            db.delete("events", null, null)
            db.delete("kv_cache", null, null)
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    private fun <T> readJsonRows(table: String, decode: (String) -> T): List<T> {
        val list = mutableListOf<T>()
        readableDatabase.rawQuery("SELECT json FROM $table", null).use { cursor ->
            while (cursor.moveToNext()) {
                runCatching { decode(cursor.getString(0)) }.getOrNull()?.let(list::add)
            }
        }
        return list
    }

    companion object {
        private const val DB_NAME = "ciel_cache.db"
        private const val DB_VERSION = 1
        private const val MAX_EVENTS = 200
    }
}
