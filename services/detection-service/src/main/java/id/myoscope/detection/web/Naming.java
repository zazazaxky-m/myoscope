package id.myoscope.detection.web;

/** The public API uses snake_case; Java uses camelCase. */
public final class Naming {

    private Naming() {}

    public static String snake(String camel) {
        if (camel == null) {
            return null;
        }
        StringBuilder out = new StringBuilder(camel.length() + 4);
        for (char c : camel.toCharArray()) {
            if (Character.isUpperCase(c)) {
                out.append('_').append(Character.toLowerCase(c));
            } else {
                out.append(c);
            }
        }
        return out.toString();
    }
}
