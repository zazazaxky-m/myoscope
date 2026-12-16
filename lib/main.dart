import 'package:material_ui/material_ui.dart';

import 'app.dart';
import 'core/app_services.dart';
import 'core/config/app_config.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  final services = AppServices.create(useMocks: AppConfig.useMockServices);
  runApp(MyoscopeApp(services: services));
}
