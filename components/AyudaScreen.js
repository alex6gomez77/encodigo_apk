import React from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { Link } from "expo-router";
import { AppText as Text } from "./AppText";
import ScreenHeader from "./ScreenHeader";
import { commonStyles } from '../styles/commonStyles.js';

export default function AyudaScreen() {
  return (
    <View style={styles.contentContainer}>
      <ScreenHeader title="AYUDA" backHref="/Principal" />

      <ScrollView style={styles.scrollView} contentContainerStyle={styles.infoBox}>
        <Text style={styles.intro}>
          ENCODIGO permite consultar la clasificación constructiva, gestionar
          obras, asignar renglones y suministros, configurar datos generales y
          obtener estimaciones de precios.
        </Text>

        <Text style={styles.sectionTitle}>Codificación PRECONS III</Text>

        <Text style={styles.question}>1. ¿Cómo busco un código?</Text>
        <Text style={styles.answer}>
          Puedes recorrer la clasificación desde Secciones, Capítulos,
          Subcapítulos y Renglones. También puedes abrir Renglones directamente
          y usar el buscador por código o descripción.
        </Text>

        <Text style={styles.question}>
          2. ¿Qué información muestra un renglón?
        </Text>
        <Text style={styles.answer}>
          Al seleccionar un renglón se muestran su código, descripción, unidad
          de medida, precio y composición. Si el renglón tiene datos asociados,
          también puedes consultar sus suministros y materiales.
        </Text>

        <Text style={styles.question}>
          3. ¿Cómo uso y elimino los filtros?
        </Text>
        <Text style={styles.answer}>
          Las pantallas de capítulos, subcapítulos y renglones muestran un
          aviso cuando existe un filtro activo. Pulsa el icono de papelera para
          eliminar ese filtro y volver a mostrar todos los registros. El
          buscador conserva la búsqueda entre sesiones.
        </Text>

        <Text style={styles.sectionTitle}>Obras</Text>

        <Text style={styles.question}>4. ¿Cómo creo una obra?</Text>
        <Text style={styles.answer}>
          Entra en Obras y pulsa el botón “+”. Completa el código, nombre,
          cliente y los demás datos solicitados. Revisa la información antes de
          guardar, porque se utiliza en los cálculos y documentos de la obra.
        </Text>

        <Text style={styles.question}>
          5. ¿Cómo activo una obra?
        </Text>
        <Text style={styles.answer}>
          En el listado de Obras, pulsa “Activar” en la obra correspondiente.
          Una obra activa puede ser seleccionada como destino al agregar
          renglones y al trabajar con preliminares.
        </Text>

        <Text style={styles.question}>
          6. ¿Cómo agrego un renglón constructivo a una obra?
        </Text>
        <Text style={styles.answer}>
          Selecciona el renglón y pulsa “Agregar a la obra”. Elige la obra, el
          objeto de obra y la cantidad, y luego confirma la operación. Puedes
          indicar si debe incluirse con materiales y decidir si deseas continuar
          en Preliminares.
        </Text>

        <Text style={styles.question}>7. ¿Para qué sirven los objetos de obra?</Text>
        <Text style={styles.answer}>
          Los objetos permiten organizar los renglones dentro de una obra.
          Puedes administrarlos desde Configuración → Objetos de Obra y
          seleccionarlos al agregar o modificar renglones.
        </Text>

        <Text style={styles.question}>
          8. ¿Qué puedo hacer en Preliminares?
        </Text>
        <Text style={styles.answer}>
          Preliminares muestra los renglones asignados a la obra activa y permite
          navegar al catálogo para añadir otros renglones. Desde esta pantalla
          puedes revisar los objetos, cantidades y datos utilizados en la obra.
        </Text>

        <Text style={styles.sectionTitle}>Partidas y cálculos</Text>

        <Text style={styles.question}>9. ¿Qué muestran los detalles de partidas?</Text>
        <Text style={styles.answer}>
          El botón de engranaje en una obra abre sus detalles de partidas.
          El concepto se obtiene de la plantilla de subpartidas asociada por
          IDSubPartida. Los totales pueden mostrar importe, importe de mano de
          obra, coeficiente de ajuste y estado.
        </Text>

        <Text style={styles.question}>10. ¿Cómo se calcula el precio de una obra?</Text>
        <Text style={styles.answer}>
          El resultado utiliza los renglones asignados, sus cantidades,
          suministros, objetos y los parámetros configurados. Verifica siempre
          los precios, unidades, cantidades y porcentajes vigentes antes de
          utilizar la estimación como presupuesto definitivo.
        </Text>

        <Text style={styles.sectionTitle}>Configuración y catálogos</Text>

        <Text style={styles.question}>11. ¿Qué contiene Configuración?</Text>
        <Text style={styles.answer}>
          Desde Configuración puedes abrir Clientes, Suministros, Objetos de
          Obra, Firmas, Datos generales y el estado de la Licencia.
        </Text>

        <Text style={styles.question}>12. ¿Dónde configuro los datos generales?</Text>
        <Text style={styles.answer}>
          En Configuración → Generales puedes revisar y modificar la empresa,
          organismo, argumentación y porcentajes utilizados por la aplicación.
          También puedes mantener perfiles salariales y datos que dependen de
          los cálculos de las obras.
        </Text>

        <Text style={styles.question}>13. ¿Para qué sirven Clientes y Suministros?</Text>
        <Text style={styles.answer}>
          Los clientes identifican a quienes se les presupuestan las obras.
          Los suministros son los recursos asociados a renglones y cálculos.
          Mantén ambos catálogos completos y revisa sus datos antes de utilizarlos.
          Desde Suministros puedes agregar Materiales con precio propio; la
          aplicación los identifica para distinguirlos al asignarlos o sustituirlos
          en el listado de cantidades.
        </Text>

        <Text style={styles.sectionTitle}>Gestión y documentos</Text>

        <Text style={styles.question}>14. ¿Cómo edito, duplico o elimino una obra?</Text>
        <Text style={styles.answer}>
          Usa el icono de edición para modificar los datos de una obra. La
          función Duplicar permite crear una copia con otro código y nombre.
          Para eliminarla, desliza la obra hacia la izquierda y confirma la
          operación. La eliminación puede ser permanente.
        </Text>

        <Text style={styles.question}>
          15. ¿Cómo importo o exporto una obra?
        </Text>
        <Text style={styles.answer}>
          En Obras están disponibles las opciones de exportación e importación
          mediante archivos compatibles con la aplicación, como archivos .fik.
          Para exportar, selecciona la obra y el destino; para importar, elige
          el archivo recibido. Estas operaciones pueden requerir una licencia
          activa.
        </Text>

        <Text style={styles.question}>
          16. ¿Cómo genero un documento Word?
        </Text>
        <Text style={styles.answer}>
          Pulsa el icono de Word en la obra correspondiente. La aplicación
          genera un documento .docx y te permite compartirlo o guardarlo según
          las opciones disponibles en el dispositivo.
        </Text>

        <Text style={styles.sectionTitle}>Documentación y soporte</Text>
        <Text style={styles.answer}>
          Consulta la normativa aplicable y verifica sus actualizaciones antes
          de utilizar los resultados de la estimación.
        </Text>
       

        <Text style={styles.question}>¿Cómo saber si hay una nueva versión?</Text>
        <Text style={styles.answer}>Consulta el proyecto ENCODIGO:</Text>
        <Link
          href="https://drive.google.com/drive/folders/1h0hZ2NKgNyqYNnEZu4GpHmPIfQX1a2Cj?usp=sharing"
          style={styles.link}
        >
          PROYECTO ENCODIGO
        </Link>

        <Text style={styles.question}>¿Cómo contactar al soporte técnico?</Text>
        <Text style={styles.answer}>
          Si tienes problemas con la aplicación, escribe a
          alex6gomez77@gmail.com o llama al +53 54256428.
        </Text>

        <Text style={styles.sectionTitle}>Control de versiones</Text>
        <Text style={styles.versionTitle}>
          Versión (APK) Beta (Build 08122026)
        </Text>
        <Text style={styles.listItem}>• Primera versión para Android.</Text>
        <Text style={styles.versionTitle}>Versión (PC) 1.1.0 (31/05/2025)</Text>
        <Text style={styles.listItem}>
          • Primera versión pública.
        </Text>
        
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  contentContainer: {
    flex: 1,
    backgroundColor: "#f5f5f5",
  },
  scrollView: {
    width: "100%",
  },
  infoBox: {
    backgroundColor: "#ffffff",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingBottom: 16,
    marginHorizontal: 5,
    ...commonStyles.shadow,
  },
  intro: {
    marginTop: 12,
    color: "#333",
    lineHeight: 20,
  },
  sectionTitle: {
    fontWeight: "bold",
    fontSize: 18,
    marginTop: 16,
    marginBottom: 8,
    color: "#2a4d8f",
  },
  question: {
    fontWeight: "bold",
    marginTop: 12,
    color: "#1a2a4d",
  },
  answer: {
    marginTop: 4,
    marginBottom: 8,
    color: "#333",
    lineHeight: 18,
  },
  link: {
    color: "#1a5fb4",
    textDecorationLine: "underline",
    marginBottom: 8,
  },
  listItem: {
    marginLeft: 16,
    color: "#444",
    marginBottom: 2,
  },
  versionTitle: {
    fontWeight: "bold",
    marginTop: 10,
    color: "#4b86b4",
  },
});
