import 'package:material_ui/material_ui.dart';

import '../../../core/theme/app_theme.dart';

/// Asks once for consent to send recordings to the server. Pops with the
/// (possibly empty) name when the user agrees, or null when they don't.
class ConsentSheet extends StatefulWidget {
  const ConsentSheet({super.key});

  @override
  State<ConsentSheet> createState() => _ConsentSheetState();
}

class _ConsentSheetState extends State<ConsentSheet> {
  final TextEditingController _name = TextEditingController();
  bool _agreed = false;

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return SafeArea(
      child: SingleChildScrollView(
        padding: EdgeInsets.fromLTRB(
          AppSpacing.xl,
          0,
          AppSpacing.xl,
          AppSpacing.xl + MediaQuery.viewInsetsOf(context).bottom,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('Kirim rekaman ke server?', style: text.titleMedium),
            const SizedBox(height: AppSpacing.sm),
            Text(
              'Setiap rekaman suara jantung akan dikirim ke server Myoscope '
              'untuk dianalisis AI. Dokter dan admin layanan dapat membuka '
              'rekaman dan hasilnya. Tanpa persetujuan, rekaman tetap di HP '
              'ini dan hanya hasil AI di HP yang tersedia.',
              style: text.bodyMedium,
            ),
            const SizedBox(height: AppSpacing.lg),
            TextField(
              controller: _name,
              maxLength: 100,
              textCapitalization: TextCapitalization.words,
              decoration: const InputDecoration(
                labelText: 'Nama yang dilihat dokter (opsional)',
                helperText: 'Kosongkan untuk memakai kode HP.',
              ),
            ),
            CheckboxListTile(
              contentPadding: EdgeInsets.zero,
              controlAffinity: ListTileControlAffinity.leading,
              value: _agreed,
              onChanged: (v) => setState(() => _agreed = v ?? false),
              title: Text(
                'Saya menyetujui pemrosesan data kesehatan saya (rekaman '
                'suara jantung dan hasil analisis) oleh Myoscope dan dokter.',
                style: text.bodyMedium,
              ),
            ),
            const SizedBox(height: AppSpacing.md),
            FilledButton(
              onPressed: _agreed
                  ? () => Navigator.of(context).pop(_name.text.trim())
                  : null,
              child: const Text('Setuju'),
            ),
            const SizedBox(height: AppSpacing.sm),
            TextButton(
              onPressed: () => Navigator.of(context).pop(),
              child: const Text('Jangan kirim'),
            ),
          ],
        ),
      ),
    );
  }
}
