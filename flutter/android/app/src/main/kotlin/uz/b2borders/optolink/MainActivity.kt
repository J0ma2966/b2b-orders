package uz.b2borders.optolink

import android.app.NotificationChannel
import android.app.NotificationManager
import android.os.Bundle
import io.flutter.embedding.android.FlutterActivity

class MainActivity : FlutterActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Канал «orders» с высокой важностью: сервер шлёт push в него, уведомление всплывает поверх экрана
        val channel = NotificationChannel("orders", "Заказы и уведомления", NotificationManager.IMPORTANCE_HIGH)
        getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
    }
}
