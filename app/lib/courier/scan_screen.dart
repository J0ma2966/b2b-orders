import 'package:material_ui/material_ui.dart';
import 'package:mobile_scanner/mobile_scanner.dart';

import '../theme.dart';
import '../ui/common.dart';
import 'ui.dart';

/// Камера для QR магазина. Возвращает считанный текст. Камера работает без интернета.
class ScanScreen extends StatefulWidget {
  const ScanScreen({super.key});
  @override
  State<ScanScreen> createState() => _ScanScreenState();
}

class _ScanScreenState extends State<ScanScreen> {
  final _controller = MobileScannerController(formats: const [BarcodeFormat.qrCode]);
  bool _done = false;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Theme(
        data: courierTheme(),
        child: Scaffold(
          backgroundColor: Colors.black,
          body: Stack(children: [
            Positioned.fill(
              child: MobileScanner(
                controller: _controller,
                onDetect: (capture) {
                  final value = capture.barcodes.map((b) => b.rawValue).whereType<String>().firstOrNull;
                  if (_done || value == null || value.isEmpty) return;
                  _done = true;
                  Navigator.of(context).pop(value);
                },
                errorBuilder: (context, error) => Center(
                  child: Padding(
                    padding: const EdgeInsets.all(32),
                    child: Column(mainAxisSize: MainAxisSize.min, children: [
                      const Icon(Icons.no_photography_rounded, color: K.yellow, size: 48),
                      const SizedBox(height: 12),
                      Text(context.t('Камера недоступна'), style: const TextStyle(fontFamily: display, color: K.ink, fontSize: 18, fontWeight: FontWeight.w600)),
                      const SizedBox(height: 8),
                      Text(context.t('Разрешите доступ к камере в настройках телефона или введите код под QR руками.'),
                          textAlign: TextAlign.center, style: const TextStyle(color: K.muted, height: 1.4)),
                    ]),
                  ),
                ),
              ),
            ),
            // Рамка прицела; если камера недоступна, её место занимает объяснение
            ValueListenableBuilder(
              valueListenable: _controller,
              builder: (context, state, _) => state.error != null
                  ? const SizedBox.shrink()
                  : Center(
                      child: IgnorePointer(
                        child: Container(
                          width: 250,
                          height: 250,
                          decoration: BoxDecoration(border: Border.all(color: K.yellow, width: 3), borderRadius: BorderRadius.circular(28)),
                        ),
                      ),
                    ),
            ),
            SafeArea(
              child: Column(children: [
                Row(children: [
                  IconButton(onPressed: () => Navigator.pop(context), icon: const Icon(Icons.close_rounded, color: Colors.white, size: 28), tooltip: context.t('Назад')),
                  const Spacer(),
                  IconButton(onPressed: () => _controller.toggleTorch(), icon: const Icon(Icons.flashlight_on_rounded, color: Colors.white), tooltip: context.t('Фонарик')),
                ]),
                const Spacer(),
                Padding(
                  padding: const EdgeInsets.all(24),
                  child: Text(context.t('Наведите камеру на QR на телефоне магазина'),
                      textAlign: TextAlign.center, style: const TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.w600)),
                ),
              ]),
            ),
          ]),
        ),
      );
}
