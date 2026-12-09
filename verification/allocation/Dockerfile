FROM eclipse-temurin:21-jre@sha256:deee19a121792ea973a52def16ed7c845f981a594df0d6a2720023b0d1ea256b

COPY tla2tools.jar /opt/tlc/tla2tools.jar
COPY LICENSE-tlaplus.txt /opt/tlc/LICENSE-tlaplus.txt
COPY LICENSE-bundled-components.txt /opt/tlc/LICENSE-bundled-components.txt

ENTRYPOINT ["java", "-XX:+UseParallelGC", "-jar", "/opt/tlc/tla2tools.jar"]
