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
    session: widget.services.session,
    localAnalysis: widget.services.localAnalysis,
    backend: widget.services.backend,
    player: widget.services.player,
    audioIsMock: widget.services.audioIsMock,
    inferenceIsMock: widget.services.inferenceIsMock,
    backendIsMock: widget.services.backendIsMock,
  );

  @override
  void initState() {
    super.initState();
    unawaited(_viewModel.loadModel());
  }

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
