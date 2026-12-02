import 'package:material_ui/material_ui.dart';

import '../theme.dart';
import 'common.dart';

class Splash extends StatelessWidget {
  const Splash({super.key});
  @override
  Widget build(BuildContext context) =>
      const Scaffold(backgroundColor: C.night, body: Center(child: Logo(height: 44, white: true)));
}
