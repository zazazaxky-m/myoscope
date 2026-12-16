import 'dart:async';

import 'package:material_ui/material_ui.dart';

import 'core/app_services.dart';
import 'core/theme/app_theme.dart';
import 'presentation/home/home_screen.dart';
import 'presentation/home/home_view_model.dart';

class MyoscopeApp extends StatefulWidget {
  const MyoscopeApp({super.key, required this.services});

  final AppServices services;

  @override
  State<MyoscopeApp> createState() => _MyoscopeAppState();
}

class _MyoscopeAppState extends State<MyoscopeApp> {
  late final HomeViewModel _viewModel = HomeViewModel(
    bluetooth: widget.services.bluetooth,
    backend: widget.services.backend,
    pipeline: widget.services.pipeline,
    isMockMode: widget.services.isMock,
  );

  @override
  void dispose() {
    _viewModel.dispose();
    unawaited(widget.services.dispose());
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Myoscope',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.light(),
      home: HomeScreen(viewModel: _viewModel),
    );
  }
}
