from __future__ import annotations

from .base import ModelPlugin, PluginContext


class RegistryError(Exception):
    pass


class ModelRegistry:
    """Known plugins, keyed by name. Only the active one is instantiated and loaded."""

    def __init__(self) -> None:
        self._plugins: dict[str, type[ModelPlugin]] = {}

    def register(self, plugin_cls: type[ModelPlugin]) -> type[ModelPlugin]:
        plugin_cls.validate_class()
        if plugin_cls.name in self._plugins:
            raise RegistryError(f"Plugin '{plugin_cls.name}' is already registered")
        self._plugins[plugin_cls.name] = plugin_cls
        return plugin_cls

    def names(self) -> list[str]:
        return sorted(self._plugins)

    def get(self, name: str) -> type[ModelPlugin]:
        try:
            return self._plugins[name]
        except KeyError:
            raise RegistryError(
                f"Unknown model '{name}'. Registered: {', '.join(self.names()) or '(none)'}"
            ) from None

    def create(self, name: str, context: PluginContext, deployment_purpose: str) -> ModelPlugin:
        """Instantiate the active plugin after the license policy check."""
        plugin_cls = self.get(name)
        if deployment_purpose == "commercial" and not plugin_cls.commercial_use_allowed:
            raise RegistryError(
                f"Model '{name}' is licensed {plugin_cls.license}, which does not allow "
                "commercial use, and DEPLOYMENT_PURPOSE=commercial."
            )
        return plugin_cls(context=context)


def default_registry() -> ModelRegistry:
    """Registry with every built-in plugin."""
    from .ast_heart_sounds import AstHeartSoundsV1

    registry = ModelRegistry()
    registry.register(AstHeartSoundsV1)
    return registry
