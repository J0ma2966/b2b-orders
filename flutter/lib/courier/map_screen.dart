import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../i18n.dart';
import 'courier_data.dart';
import 'courier_shell.dart';
import 'deliveries_screen.dart';
import 'ui.dart';

/// Карта доставок: точки магазинов на сегодня (оранжевые) и замены (фиолетовые).
class CourierMapTab extends StatelessWidget {
  const CourierMapTab({super.key});
  @override
  Widget build(BuildContext context) {
    final data = context.watch<CourierData>();
    final l = context.watch<Lang>();
    const orange = Color(0xFFF59E0B), violet = Color(0xFF7C3AED);
    final points = <(LatLng, Color, VoidCallback?)>[];
    for (final v in [...data.todo, ...data.later.where((x) => !x.doneHere)]) {
      final lat = (v.d['deliveryLat'] ?? v.shop['lat']) as num?, lng = (v.d['deliveryLng'] ?? v.shop['lng']) as num?;
      if (lat != null && lng != null) points.add((LatLng(lat.toDouble(), lng.toDouble()), orange, () => openDelivery(context, v.id)));
    }
    for (final r in data.replacements) {
      final shop = r['shop'] as Map?;
      final lat = shop?['lat'] as num?, lng = shop?['lng'] as num?;
      if (lat != null && lng != null) points.add((LatLng(lat.toDouble(), lng.toDouble()), violet, null));
    }
    Widget legend(Color c, String t) => Row(mainAxisSize: MainAxisSize.min, children: [
          Container(width: 12, height: 12, decoration: BoxDecoration(color: c, shape: BoxShape.circle)),
          const SizedBox(width: 6),
          Text(t, style: const TextStyle(color: K.ink, fontSize: 14)),
        ]);
    return Padding(
      padding: EdgeInsets.fromLTRB(16, 16, 16, courierNavGap(context)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(l.t('Карта доставок'), style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700, color: K.ink)),
        const SizedBox(height: 10),
        Row(children: [legend(orange, l.t('Доставки')), const SizedBox(width: 14), legend(violet, l.t('Замены'))]),
        const SizedBox(height: 10),
        Expanded(
          child: ClipRRect(
            borderRadius: BorderRadius.circular(16),
            child: Container(
              decoration: BoxDecoration(color: const Color(0xFFDDDDDD), border: Border.all(color: K.line), borderRadius: BorderRadius.circular(16)),
              child: points.isEmpty
                  ? Center(child: Text(l.t('Точек на карте пока нет'), style: const TextStyle(color: Color(0xFF4B5563))))
                  : FlutterMap(
                      options: MapOptions(
                        initialCameraFit: points.length == 1 ? null : CameraFit.bounds(bounds: LatLngBounds.fromPoints([for (final p in points) p.$1]), padding: const EdgeInsets.all(48)),
                        initialCenter: points.first.$1,
                        initialZoom: 14,
                      ),
                      children: [
                        TileLayer(urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', userAgentPackageName: 'uz.b2borders.app'),
                        MarkerLayer(markers: [
                          for (final p in points)
                            Marker(
                              point: p.$1,
                              width: 22,
                              height: 22,
                              child: GestureDetector(
                                onTap: p.$3,
                                child: Container(decoration: BoxDecoration(color: p.$2, shape: BoxShape.circle, border: Border.all(color: Colors.white, width: 2))),
                              ),
                            ),
                        ]),
                        Align(
                          alignment: Alignment.bottomRight,
                          child: Container(color: const Color(0xCCFFFFFF), padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2), child: const Text('© OpenStreetMap', style: TextStyle(fontSize: 11, color: Color(0xFF333333)))),
                        ),
                      ],
                    ),
            ),
          ),
        ),
      ]),
    );
  }
}
