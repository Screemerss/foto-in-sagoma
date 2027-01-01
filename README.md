<img src="docs/logo.png" width="88" alt="Logo screemerssoftware">

# Foto in sagoma · Photo to outline

**Fotografa un oggetto piatto su un foglio A4 e ottieni la sagoma in millimetri, pronta da stampare in 3D.**
Plugin per OrcaSlicer, gratis e open source, di **screemerssoftware**.

*Photograph a flat object on an A4 sheet and get its outline in millimetres, ready to 3D print. An OrcaSlicer plugin, free and open source. The interface is in English and Italian.*

> **Prototipo 0.1.0.** Provato con foto simulate e dentro OrcaSlicer 2.5 su Windows: la scheda si apre e il modello arriva sul piatto con le misure giuste. **Mancano ancora le prove con foto vere** e su macOS e Linux. Per gli incastri controlla sempre una misura col calibro.
>
> Limite noto: in OrcaSlicer le impostazioni scelte non restano dopo il riavvio.

![Contorno riconosciuto](docs/contorno.png)

## Cosa fa

- Trova il foglio (A4, A3, A5 o Letter), corregge la prospettiva e calcola la scala. Gli angoli si possono spostare a mano.
- Ricava il contorno e i fori. Puoi chiudere un foro, renderlo tondo o aggiungerne uno.
- Con una o due misure prese col calibro corregge la scala, anche per l'errore dovuto allo spessore.
- Crea tre modelli: **copia** del pezzo, **vassoio** sagomato, **supporto a muro** con labbro e fori per le viti.
- Funziona senza internet: la foto non lascia il computer.

![Supporto a muro](docs/muro.png)

## Come si usa

In OrcaSlicer 2.5 o più recente: scarica [`photo_to_outline.py`](orca/dist/photo_to_outline.py), apri la finestra dei plugin e installalo come plugin locale. Su Windows il modello va direttamente sul piatto; su macOS e Linux viene salvato un STL da importare.

Nel browser: scarica il progetto e apri `index.html`.

Per la foto: oggetto piatto al centro del foglio ben steso, foglio tutto nell'inquadratura, telefono in alto e parallelo al tavolo, luce senza ombre nette. Gli oggetti bianchi, lucidi o alti danno risultati meno precisi.

## Per chi sviluppa

- `motore.js`: misura e solidi, senza interfaccia
- `index.html`: la pagina
- `python orca/build_orca_plugin.py`: crea il plugin in `orca/dist/`
- `node prove/prova.js`: precisione e mesh su foto simulate
- `python prove/prova_plugin.py`: il plugin con un finto OrcaSlicer

## Licenza

[MIT](LICENSE). Il logo screemerssoftware identifica l'autore e non è coperto dalla licenza MIT. Componenti di altri: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

[Sostienimi su Ko-fi](https://ko-fi.com/screemerss)
