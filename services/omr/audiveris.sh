#!/bin/sh
# Starts Audiveris in the container. The Java options are its own release's,
# with a smaller heap. Its jar has to come first: it finds its resources
# beside whatever does.
app=/opt/audiveris/lib/app
exec java \
  --add-exports=java.desktop/sun.awt.image=ALL-UNNAMED \
  --enable-native-access=ALL-UNNAMED \
  -Dfile.encoding=UTF-8 \
  -Xmx4g \
  -cp "$app/audiveris.jar:$app/*" \
  Audiveris "$@"
